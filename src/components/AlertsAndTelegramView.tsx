import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { getMemorySessionToken } from '../engine/platformClient.ts';
import { DEFAULT_TELEGRAM_FORMAT } from '../engine/defaultSettings.ts';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  Language,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  TelegramCardTheme,
  TelegramDeliveryMode,
  TelegramMessageFormatSettings,
  TelegramMessageLanguage,
  TelegramRecipient,
  TelegramTemplateStyle,
  TelegramTpDisplayMode,
} from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';

interface BotDiscoveryInfo {
  ok: boolean;
  tokenConfigured: boolean;
  tokenSource?: 'custom' | 'env' | 'none';
  tokenMasked?: string | null;
  botUsername: string | null;
  botName: string | null;
  botUrl: string | null;
  detectedChats: Array<{ chatId: string; label: string; type: string }>;
  error?: string;
}

interface TextPreviewResponse {
  ok: boolean;
  symbol: string;
  captionHtml: string;
  fullHtml: string;
  charCount: number;
}

interface AlertsAndTelegramViewProps {
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  alerts: AlertLogEntry[];
  signalHistory: SignalHistoryEntry[];
  availableSymbols?: string[];
  lang: Language;
  readOnly?: boolean;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onRefreshAlerts: () => Promise<void>;
  onClearAlerts: () => Promise<void>;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
}

const STRATEGY_LABELS: Array<{ id: StrategyId; ar: string; en: string }> = [
  { id: 'scalpingExplosion', ar: 'سكالبينغ قيد الانفجار', en: 'Exploding Scalps' },
  { id: 'earlyDetection', ar: 'الكشف المبكر المتقدم', en: 'Early Detection' },
  { id: 'preBreakout', ar: 'ما قبل الاختراق', en: 'Pre-Breakout' },
  { id: 'explosion', ar: 'الانفجارات / الارتداد', en: 'Explosion / Rebound' },
  { id: 'momentum', ar: 'الزخم', en: 'Momentum' },
  { id: 'breakout', ar: 'الاختراق', en: 'Breakout' },
  { id: 'scalping', ar: 'السكالبينج', en: 'Scalping' },
  { id: 'trendPullbackScalper', ar: 'Trend Pullback Scalper', en: 'Trend Pullback Scalper' },
];

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Deterministic, XSS-safe parser for Telegram's tiny HTML subset
 * (<b>, <u>, <i>, <code>, <pre>, <blockquote>, <a href="...">)
 */
function renderTelegramHtmlNodes(html: string): React.ReactNode[] {
  const tokenRegex = /(<\/?(?:b|u|i|code|pre|blockquote|a)(?:\s+href="([^"]*)")?>)/gi;
  let keyCounter = 0;

  interface Frame {
    tag: string;
    href?: string;
    children: React.ReactNode[];
  }

  const root: Frame = { tag: 'root', children: [] };
  const stack: Frame[] = [root];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushText = (raw: string) => {
    if (!raw) return;
    const decoded = decodeHtmlEntities(raw);
    stack[stack.length - 1].children.push(decoded);
  };

  const wrapFrame = (frame: Frame): React.ReactNode => {
    const k = `tg-${keyCounter++}`;
    switch (frame.tag) {
      case 'b':
        return (
          <strong key={k} className="font-bold text-white">
            {frame.children}
          </strong>
        );
      case 'u':
        return (
          <span key={k} className="underline decoration-[#10B981]/80 underline-offset-2 text-[#10B981]">
            {frame.children}
          </span>
        );
      case 'i':
        return (
          <em key={k} className="italic text-slate-300">
            {frame.children}
          </em>
        );
      case 'code':
        return (
          <code
            key={k}
            className="px-1 py-0.5 rounded bg-[#0D1829] text-[#F0B90B] font-mono text-[11px] tabular-nums"
          >
            {frame.children}
          </code>
        );
      case 'pre':
        return (
          <pre
            key={k}
            dir="ltr"
            className="my-1.5 p-2.5 rounded-lg bg-[#050911] border border-[#1E2D47] font-mono text-[11px] leading-relaxed text-[#E2E8F0] overflow-x-auto tabular-nums text-left"
          >
            {frame.children}
          </pre>
        );
      case 'blockquote':
        return (
          <blockquote
            key={k}
            className="my-1.5 ps-2.5 py-1 border-s-2 border-[#38BDF8] bg-[#0B1526] rounded-e text-slate-200 text-[11px]"
          >
            {frame.children}
          </blockquote>
        );
      case 'a': {
        const safeHref =
          frame.href && /^https:\/\/(www\.)?binance\.com\//i.test(frame.href)
            ? frame.href
            : undefined;
        if (!safeHref) return <span key={k} className="text-[#38BDF8]">{frame.children}</span>;
        return (
          <a
            key={k}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#38BDF8] hover:underline font-medium"
          >
            {frame.children}
          </a>
        );
      }
      default:
        return <React.Fragment key={k}>{frame.children}</React.Fragment>;
    }
  };

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      pushText(html.slice(lastIndex, match.index));
    }
    const rawTag = match[1];
    const isClose = rawTag.startsWith('</');
    const tagNameMatch = /^<\/?([a-z]+)/i.exec(rawTag);
    const tagName = (tagNameMatch?.[1] || '').toLowerCase();

    if (!isClose) {
      stack.push({ tag: tagName, href: match[2], children: [] });
    } else if (stack.length > 1) {
      const top = stack[stack.length - 1];
      if (top.tag === tagName) {
        stack.pop();
        stack[stack.length - 1].children.push(wrapFrame(top));
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < html.length) {
    pushText(html.slice(lastIndex));
  }

  while (stack.length > 1) {
    const popped = stack.pop()!;
    stack[stack.length - 1].children.push(wrapFrame(popped));
  }

  return root.children;
}

export interface UnusualVolumeTelegramToggleProps {
  enabled: boolean;
  isAr: boolean;
  onChange: (enabled: boolean) => void;
}

export const UnusualVolumeTelegramToggle: React.FC<
  UnusualVolumeTelegramToggleProps
> = ({ enabled, isAr, onChange }) => (
  <div className="text-xs">
    <label
      htmlFor="toggle-unusual-volume-telegram"
      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
        enabled
          ? 'bg-[#38BDF8]/[0.07] border-[#38BDF8]/40'
          : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
      }`}
    >
      <input
        id="toggle-unusual-volume-telegram"
        data-testid="unusual-volume-telegram-toggle"
        type="checkbox"
        checked={enabled}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[#38BDF8] mt-0.5 shrink-0"
      />
      <div>
        <div className="font-bold text-white">
          {isAr
            ? 'إشعارات تيليجرام لحجم التداول غير المعتاد (Unusual Volume)'
            : 'Unusual Volume Telegram Notifications'}
        </div>
        <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
          {isAr
            ? 'استلام إشعار عبر تيليجرام عندما يكتشف الماسح ارتفاعاً غير معتاد في حجم التداول.'
            : 'Receive a Telegram notification when the scanner detects unusual trading volume.'}
        </div>
      </div>
    </label>
  </div>
);

export const AlertsAndTelegramView: React.FC<AlertsAndTelegramViewProps> = ({
  settings,
  diagnostics,
  alerts,
  signalHistory,
  availableSymbols = [],
  lang,
  readOnly = false,
  onUpdateSettings,
  onResetSettings,
  onRefreshAlerts,
  onClearAlerts,
  soundEnabled = true,
  onToggleSound,
}) => {
  const isAr = lang === 'ar';
  const tg = settings.telegram;

  const savedFormat: TelegramMessageFormatSettings = useMemo(
    () => ({
      ...DEFAULT_TELEGRAM_FORMAT,
      ...(tg.format || {}),
    }),
    [tg.format]
  );

  const [chatId, setChatId] = useState(tg.chatId);
  const [minScore, setMinScore] = useState(tg.minScore);
  const [cooldownMinutes, setCooldownMinutes] = useState(tg.cooldownMinutes);
  const [maxAlertsPerHour, setMaxAlertsPerHour] = useState(tg.maxAlertsPerHour);

  // Bot Token configuration (write-only input; server never sends back raw token)
  const [tokenDraft, setTokenDraft] = useState('');
  const [showTokenDraft, setShowTokenDraft] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [tokenFeedback, setTokenFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Bot Members / Recipients
  const [newMemberLabel, setNewMemberLabel] = useState('');
  const [newMemberChatId, setNewMemberChatId] = useState('');
  const [memberFeedback, setMemberFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testingMemberId, setTestingMemberId] = useState<string | null>(null);

  const [headerTagDraft, setHeaderTagDraft] = useState(savedFormat.customHeaderTag || '');
  const [footerNoteDraft, setFooterNoteDraft] = useState(savedFormat.customFooterNote || '');
  const [textPreviewTab, setTextPreviewTab] = useState<'active' | 'caption' | 'full'>('active');
  const [textPreview, setTextPreview] = useState<TextPreviewResponse | null>(null);
  const [loadingTextPreview, setLoadingTextPreview] = useState(false);

  const [saving, setSaving] = useState(false);
  const [confirmGlobalReset, setConfirmGlobalReset] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [formatSaveMsg, setFormatSaveMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [botInfo, setBotInfo] = useState<BotDiscoveryInfo | null>(null);
  const [loadingBotInfo, setLoadingBotInfo] = useState(false);
  const [previewSymbol, setPreviewSymbol] = useState<string>('');
  const [previewNonce, setPreviewNonce] = useState<number>(() => Date.now());
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState<string>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'sent' | 'failed'>('all');

  const recipients: TelegramRecipient[] = useMemo(
    () => (Array.isArray(tg.recipients) ? tg.recipients : []),
    [tg.recipients]
  );

  const activeTargetsCount = useMemo(() => {
    const ids = new Set<string>();
    const primary = chatId.trim();
    if (/^-?\d{5,20}$/.test(primary)) ids.add(primary);
    for (const r of recipients) {
      if (r.enabled && /^-?\d{5,20}$/.test(r.chatId.trim())) {
        ids.add(r.chatId.trim());
      }
    }
    return ids.size;
  }, [chatId, recipients]);

  const tokenConfigured =
    botInfo?.tokenConfigured ?? diagnostics?.telegramTokenConfigured ?? false;
  const tokenSource =
    botInfo?.tokenSource ?? diagnostics?.telegramTokenSource ?? (tokenConfigured ? 'env' : 'none');
  const tokenMasked =
    botInfo?.tokenMasked ?? diagnostics?.telegramTokenMasked ?? null;

  const fetchBotInfo = useCallback(async () => {
    setLoadingBotInfo(true);
    try {
      const res = await safeFetchJson<BotDiscoveryInfo>('/api/telegram/bot-info', undefined, 4000);
      if (res.ok && res.data) {
        setBotInfo(res.data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingBotInfo(false);
    }
  }, []);

  useEffect(() => {
    fetchBotInfo();
  }, [fetchBotInfo]);

  useEffect(() => {
    setChatId(tg.chatId);
    setMinScore(tg.minScore);
    setCooldownMinutes(tg.cooldownMinutes);
    setMaxAlertsPerHour(tg.maxAlertsPerHour);
  }, [tg.chatId, tg.minScore, tg.cooldownMinutes, tg.maxAlertsPerHour]);

  useEffect(() => {
    setHeaderTagDraft(savedFormat.customHeaderTag || '');
    setFooterNoteDraft(savedFormat.customFooterNote || '');
  }, [savedFormat.customHeaderTag, savedFormat.customFooterNote]);

  const effectivePreviewFormat: TelegramMessageFormatSettings = useMemo(
    () => ({
      ...savedFormat,
      customHeaderTag: headerTagDraft,
      customFooterNote: footerNoteDraft,
    }),
    [savedFormat, headerTagDraft, footerNoteDraft]
  );

  const fetchTextPreview = useCallback(async () => {
    setLoadingTextPreview(true);
    try {
      const res = await safeFetchJson<TextPreviewResponse>(
        '/api/telegram/preview-text',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: previewSymbol || undefined,
            format: effectivePreviewFormat,
          }),
        },
        4000
      );
      if (res.ok && res.data?.ok) {
        setTextPreview(res.data);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingTextPreview(false);
    }
  }, [previewSymbol, effectivePreviewFormat]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTextPreview();
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchTextPreview, previewNonce]);

  const handleRequestBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
  };

  const handleSaveBotToken = async () => {
    const clean = tokenDraft.trim();
    if (!/^\d{6,15}:[A-Za-z0-9_-]{25,70}$/.test(clean)) {
      setTokenFeedback({
        ok: false,
        message: isAr
          ? 'صيغة التوكن غير صحيحة — مثال: 123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx'
          : 'Invalid Bot Token format — expected format like 123456789:AAH...',
      });
      return;
    }

    setSavingToken(true);
    setTokenFeedback(null);
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        tokenConfigured?: boolean;
        tokenSource?: 'custom' | 'env' | 'none';
        tokenMasked?: string | null;
        botUsername?: string | null;
        botName?: string | null;
        botUrl?: string | null;
        detectedChats?: Array<{ chatId: string; label: string; type: string }>;
        error?: string;
      }>(
        '/api/telegram/bot-token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: clean }),
        },
        8000
      );

      if (res.ok && res.data?.ok) {
        setTokenDraft('');
        setShowTokenDraft(false);
        setBotInfo({
          ok: true,
          tokenConfigured: true,
          tokenSource: res.data.tokenSource || 'custom',
          tokenMasked: res.data.tokenMasked || null,
          botUsername: res.data.botUsername || null,
          botName: res.data.botName || null,
          botUrl: res.data.botUrl || null,
          detectedChats: res.data.detectedChats || [],
        });
        setTokenFeedback({
          ok: true,
          message: isAr
            ? `تم التحقق وحفظ توكن البوت بأمان على الخادم${res.data.botUsername ? ` (@${res.data.botUsername})` : ''}.`
            : `Bot Token verified & saved securely on server${res.data.botUsername ? ` (@${res.data.botUsername})` : ''}.`,
        });
        await onRefreshAlerts();
      } else {
        setTokenFeedback({
          ok: false,
          message:
            res.data?.error ||
            res.error ||
            (isAr
              ? 'رفض Telegram هذا التوكن — تأكد من نسخه كاملاً من BotFather.'
              : 'Telegram rejected this Bot Token — check BotFather.'),
        });
      }
    } finally {
      setSavingToken(false);
    }
  };

  const handleClearCustomToken = async () => {
    setSavingToken(true);
    setTokenFeedback(null);
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        tokenConfigured?: boolean;
        tokenSource?: 'custom' | 'env' | 'none';
        tokenMasked?: string | null;
      }>('/api/telegram/bot-token', { method: 'DELETE' }, 5000);

      if (res.ok && res.data?.ok) {
        setTokenFeedback({
          ok: true,
          message: res.data.tokenConfigured
            ? isAr
              ? 'تمت إزالة التوكن المخصص والعودة لتوكن الخادم.'
              : 'Custom token removed; reverted to server environment token.'
            : isAr
              ? 'تمت إزالة توكن البوت المخصص.'
              : 'Custom Bot Token removed.',
        });
        await fetchBotInfo();
        await onRefreshAlerts();
      }
    } finally {
      setSavingToken(false);
    }
  };

  const handleAddMember = async (
    chatIdInput?: string,
    labelInput?: string
  ) => {
    const cid = (chatIdInput ?? newMemberChatId).trim();
    const lbl = (labelInput ?? newMemberLabel).trim() || cid;
    setMemberFeedback(null);

    if (!/^-?\d{5,20}$/.test(cid)) {
      setMemberFeedback({
        ok: false,
        message: isAr
          ? 'معرّف Chat ID غير صالح (يجب أن يكون أرقاماً مثل 123456789 أو -100123456789).'
          : 'Invalid Chat ID format (numeric ID such as 123456789 or -100...).',
      });
      return;
    }

    if (recipients.some((r) => r.chatId.trim() === cid)) {
      setMemberFeedback({
        ok: false,
        message: isAr
          ? `المعرّف ${cid} مضاف بالفعل في قائمة الأعضاء.`
          : `Chat ID ${cid} is already in the members list.`,
      });
      return;
    }

    const nextMember: TelegramRecipient = {
      id: `rcp-${cid}-${Date.now()}`,
      chatId: cid,
      label: lbl.slice(0, 48),
      enabled: true,
      addedAt: Date.now(),
    };
    const nextRecipients = [...recipients, nextMember];

    await onUpdateSettings({
      telegram: {
        ...tg,
        recipients: nextRecipients,
      },
    });
    if (!chatIdInput) {
      setNewMemberChatId('');
      setNewMemberLabel('');
    }
    setMemberFeedback({
      ok: true,
      message: isAr
        ? `تمت إضافة العضو «${nextMember.label}» (${cid}) بنجاح.`
        : `Added member "${nextMember.label}" (${cid}).`,
    });
    await onRefreshAlerts();
  };

  const handleAddAllDetectedMembers = async () => {
    const detected = botInfo?.detectedChats || [];
    const existingIds = new Set([
      chatId.trim(),
      ...recipients.map((r) => r.chatId.trim()),
    ]);
    const toAdd = detected.filter((c) => !existingIds.has(c.chatId.trim()));
    if (toAdd.length === 0) return;

    const nextRecipients: TelegramRecipient[] = [
      ...recipients,
      ...toAdd.map((c, idx) => ({
        id: `rcp-${c.chatId}-${Date.now() + idx}`,
        chatId: c.chatId.trim(),
        label: (c.label || c.chatId).slice(0, 48),
        enabled: true,
        addedAt: Date.now(),
      })),
    ];

    await onUpdateSettings({
      telegram: {
        ...tg,
        recipients: nextRecipients,
      },
    });
    setMemberFeedback({
      ok: true,
      message: isAr
        ? `تمت إضافة ${toAdd.length} أعضاء مكتشفين إلى قائمة الإرسال.`
        : `Added ${toAdd.length} detected subscriber(s).`,
    });
    await onRefreshAlerts();
  };

  const handleToggleMember = async (memberId: string) => {
    const nextRecipients = recipients.map((r) =>
      r.id === memberId ? { ...r, enabled: !r.enabled } : r
    );
    await onUpdateSettings({
      telegram: {
        ...tg,
        recipients: nextRecipients,
      },
    });
    await onRefreshAlerts();
  };

  const handleRemoveMember = async (memberId: string) => {
    const nextRecipients = recipients.filter((r) => r.id !== memberId);
    await onUpdateSettings({
      telegram: {
        ...tg,
        recipients: nextRecipients,
      },
    });
    await onRefreshAlerts();
  };

  const handleTestMember = async (member: TelegramRecipient) => {
    setTestingMemberId(member.id);
    setMemberFeedback(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/telegram/test',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: member.chatId,
            symbol: previewSymbol || undefined,
          }),
        },
        8000
      );
      if (res.ok && res.data?.ok) {
        setMemberFeedback({
          ok: true,
          message: isAr
            ? `تم إرسال رسالة الاختبار إلى «${member.label}» بنجاح.`
            : `Test message delivered to "${member.label}".`,
        });
        await onRefreshAlerts();
      } else {
        setMemberFeedback({
          ok: false,
          message:
            res.data?.error ||
            (isAr ? 'فشل الإرسال لهذا العضو.' : 'Failed sending to member.'),
        });
      }
    } finally {
      setTestingMemberId(null);
    }
  };

  const handleSelectDetectedChat = async (detectedId: string) => {
    setChatId(detectedId);
    setSaving(true);
    setSaveMsg(null);
    try {
      await onUpdateSettings({
        telegram: {
          ...tg,
          enabled: true,
          chatId: detectedId,
          minScore,
          cooldownMinutes,
          maxAlertsPerHour,
        },
      });
      setSaveMsg(
        isAr
          ? `تم ربط Chat ID الأساسي (${detectedId}) وتفعيل تنبيهات Telegram.`
          : `Linked primary Chat ID (${detectedId}) and enabled Telegram alerts.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTelegram = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await onUpdateSettings({
        telegram: {
          ...tg,
          chatId: chatId.trim(),
          minScore,
          cooldownMinutes,
          maxAlertsPerHour,
          format: effectivePreviewFormat,
        },
      });
      setSaveMsg(
        isAr
          ? 'تم حفظ إعدادات Telegram وتنسيق الرسائل بنجاح.'
          : 'Telegram controls & message format saved.'
      );
      setPreviewNonce(Date.now());
      await onRefreshAlerts();
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFormat = async (
    patch: Partial<TelegramMessageFormatSettings>,
    note?: string
  ) => {
    const nextFormat: TelegramMessageFormatSettings = {
      ...savedFormat,
      customHeaderTag: headerTagDraft,
      customFooterNote: footerNoteDraft,
      ...patch,
    };
    setFormatSaveMsg(null);
    await onUpdateSettings({
      telegram: {
        ...tg,
        format: nextFormat,
      },
    });
    setPreviewNonce(Date.now());
    if (note) {
      setFormatSaveMsg(note);
    }
  };

  const applyFormatPreset = async (
    preset: 'global_balanced' | 'institutional_ar' | 'fast_scalp'
  ) => {
    if (preset === 'global_balanced') {
      setHeaderTagDraft('');
      setFooterNoteDraft('');
      await handleUpdateFormat(
        {
          ...DEFAULT_TELEGRAM_FORMAT,
          deliveryMode: 'photo_and_caption',
          messageLanguage: 'ar',
          cardTheme: 'obsidian_gold',
        },
        isAr ? 'تم تطبيق قالب «عالمي متوازن».' : 'Applied Global Balanced format.'
      );
    } else if (preset === 'institutional_ar') {
      setHeaderTagDraft(isAr ? 'تقرير الرادار المؤسسي' : 'INSTITUTIONAL RADAR');
      setFooterNoteDraft(
        isAr ? 'مراقبة كمية فورية عبر الشموع المغلقة' : 'Closed-candle quantitative telemetry'
      );
      await handleUpdateFormat(
        {
          deliveryMode: 'photo_then_full_text',
          messageLanguage: 'ar',
          cardTheme: 'emerald_pro',
          includeEntryExitMatrix: true,
          includeWatchZone: true,
          includeRiskRewardRatio: true,
          includeOutcomeReplies: true,
          tpDisplayMode: 'all_3',
          includeIndicators: true,
          includeStrategyConfluence: true,
          includeRiskAndReasons: true,
          includeBinanceButton: true,
          customHeaderTag: isAr ? 'تقرير الرادار المؤسسي' : 'INSTITUTIONAL RADAR',
          customFooterNote: isAr
            ? 'مراقبة كمية فورية عبر الشموع المغلقة'
            : 'Closed-candle quantitative telemetry',
        },
        isAr ? 'تم تطبيق قالب «التقرير العربي المؤسسي».' : 'Applied Institutional Full AR format.'
      );
    } else {
      setHeaderTagDraft(isAr ? 'انفجار سكالبينغ سريع' : 'FAST SCALP');
      setFooterNoteDraft('');
      await handleUpdateFormat(
        {
          deliveryMode: 'photo_and_caption',
          messageLanguage: 'ar',
          cardTheme: 'terminal_slate',
          includeEntryExitMatrix: true,
          includeWatchZone: true,
          includeRiskRewardRatio: true,
          includeOutcomeReplies: true,
          tpDisplayMode: 'tp1_tp2',
          includeIndicators: true,
          includeStrategyConfluence: false,
          includeRiskAndReasons: false,
          includeBinanceButton: true,
          customHeaderTag: isAr ? 'انفجار سكالبينغ سريع' : 'FAST SCALP',
          customFooterNote: '',
        },
        isAr ? 'تم تطبيق قالب «سكالبينغ سريع وموجز».' : 'Applied Compact Fast Scalp format.'
      );
    }
  };

  const handleGlobalReset = async () => {
    setSaving(true);
    setSaveMsg(null);
    setFormatSaveMsg(null);
    try {
      await onResetSettings(true);
      setConfirmGlobalReset(false);
      setPreviewNonce(Date.now());
      setSaveMsg(
        isAr
          ? 'تمت إعادة ضبط كافة الإعدادات للوضع العالمي الافتراضي مع الإبقاء على ربط البوت نشطاً.'
          : 'All settings reset to Global Pro Defaults with your Telegram bot kept connected.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestTelegram = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/telegram/test',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatId.trim(),
            symbol: previewSymbol || undefined,
          }),
        },
        8000
      );

      if (res.ok && res.data) {
        setTestResult({
          ok: Boolean(res.data.ok),
          message: res.data.ok
            ? isAr
              ? 'تم إرسال بطاقة الإشارة المنسّقة بالصورة والرسالة العربية إلى Telegram بنجاح.'
              : 'Formatted PNG Signal Card + message delivered via Telegram API.'
            : res.data.error || 'Telegram API rejected request',
        });
        await onRefreshAlerts();
      } else {
        setTestResult({
          ok: false,
          message: isAr
            ? 'يتطلب اختبار الإرسال تشغيل خادم Node.js مع توكن البوت.'
            : 'Telegram testing requires the Node.js backend with Bot Token configured.',
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDispatchEligible = async () => {
    setDispatching(true);
    setTestResult(null);
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        error?: string;
        eligible?: number;
        sent?: number;
        deduplicated?: number;
        failed?: number;
        scannedPairs?: number;
      }>(
        '/api/telegram/dispatch-now',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearDedup: true }),
        },
        15000
      );

      if (res.ok && res.data?.ok) {
        const sent = res.data.sent ?? 0;
        const eligible = res.data.eligible ?? 0;
        const scanned = res.data.scannedPairs ?? 0;
        setTestResult({
          ok: sent > 0 || eligible === 0,
          message: isAr
            ? sent > 0
              ? `تم تقييم ${scanned} عملة وإرسال ${sent} تنبيه منسّق إلى Telegram بنجاح.`
              : `تم تقييم ${scanned} عملة: لم تطابق أي عملة شروط الإرسال الحالية (الدرجة ≥ ${minScore}).`
            : sent > 0
              ? `Evaluated ${scanned} pairs and sent ${sent} alert(s) to Telegram.`
              : `Evaluated ${scanned} pairs: 0 setups matched current rules (Min Score ≥ ${minScore}).`,
        });
        await onRefreshAlerts();
      } else {
        setTestResult({
          ok: false,
          message:
            res.data?.error ||
            res.error ||
            (isAr
              ? 'تعذّر إرسال التنبيهات — تأكد من تفعيل التنبيهات وصحة Chat ID.'
              : 'Failed to dispatch alerts — verify Telegram is enabled and Chat ID is valid.'),
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setDispatching(false);
    }
  };

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toUpperCase();
    return alerts.filter((a) => {
      if (q && !a.symbol.includes(q) && !a.alertType.toUpperCase().includes(q)) {
        return false;
      }
      if (strategyFilter !== 'all' && a.strategy !== strategyFilter) {
        return false;
      }
      if (deliveryFilter === 'sent' && !a.telegramSent) return false;
      if (deliveryFilter === 'failed' && a.telegramSent) return false;
      return true;
    });
  }, [alerts, search, strategyFilter, deliveryFilter]);

  const previewUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (previewSymbol) params.set('symbol', previewSymbol);
    params.set('theme', effectivePreviewFormat.cardTheme);
    params.set('lang', effectivePreviewFormat.messageLanguage);
    params.set('tpMode', effectivePreviewFormat.tpDisplayMode || 'all_3');
    params.set('showLevels', String(effectivePreviewFormat.includeEntryExitMatrix));
    params.set('showWatchZone', String(effectivePreviewFormat.includeWatchZone !== false));
    params.set('showRR', String(effectivePreviewFormat.includeRiskRewardRatio !== false));
    params.set('showIndicators', String(effectivePreviewFormat.includeIndicators));
    params.set('showConfluence', String(effectivePreviewFormat.includeStrategyConfluence));
    if (headerTagDraft.trim()) params.set('headerTag', headerTagDraft.trim());
    if (footerNoteDraft.trim()) params.set('footerNote', footerNoteDraft.trim());
    params.set('v', String(previewNonce));
    return `/api/telegram/preview-card?${params.toString()}`;
  }, [
    previewSymbol,
    effectivePreviewFormat,
    headerTagDraft,
    footerNoteDraft,
    previewNonce,
  ]);

  const [previewImgSrc, setPreviewImgSrc] = useState<string>(previewUrl);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const token = getMemorySessionToken();
    fetch(previewUrl, {
      credentials: 'same-origin',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewImgSrc(objectUrl);
      })
      .catch(() => {
        if (active) setPreviewImgSrc(previewUrl);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewUrl]);

  const activeHtmlPreview = useMemo(() => {
    if (!textPreview) return '';
    if (textPreviewTab === 'full') return textPreview.fullHtml;
    if (textPreviewTab === 'caption') return textPreview.captionHtml;
    return savedFormat.deliveryMode === 'text_only'
      ? textPreview.fullHtml
      : textPreview.captionHtml;
  }, [textPreview, textPreviewTab, savedFormat.deliveryMode]);

  const activeSymbolName = textPreview?.symbol || previewSymbol || 'SOLUSDT';

  return (
    <div className="scalping-telegram-center space-y-5">
      {/* 1. Unified Telegram Status Strip */}
      {readOnly ? (
        <section className="grid grid-cols-1 md:grid-cols-3 bg-[#0B1220] border border-[#1B2942] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#1B2942] rtl:md:divide-x-reverse overflow-hidden">
          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'حالة قناة تنبيهات تيليجرام' : 'Telegram Signal Channel'}
            </div>
            <div
              className={`text-sm font-bold mt-1 ${
                tokenConfigured && tg.enabled ? 'text-[#10B981]' : 'text-[#F0B90B]'
              }`}
            >
              {tokenConfigured
                ? tg.enabled
                  ? isAr
                    ? 'متصل ومفعّل'
                    : 'Connected & Active'
                  : isAr
                    ? 'متصل (متوقف مؤقتاً)'
                    : 'Connected (Paused)'
                : isAr
                  ? 'غير مفعّل'
                  : 'Not Configured'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'تنبيهات اليوم المرسلة' : "Today's Signals Sent"}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
              {diagnostics?.telegramTodayCount ?? 0}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'آخر إشعار ناجح' : 'Last Signal Dispatched'}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-200 mt-1.5">
              {formatDateTime(diagnostics?.telegramLastSuccessAt || null, lang)}
            </div>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-2 md:grid-cols-5 bg-[#0B1220] border border-[#1B2942] rounded-xl divide-y md:divide-y-0 md:divide-x divide-[#1B2942] rtl:md:divide-x-reverse overflow-hidden">
          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'حالة توكن البوت' : 'Bot Token Status'}
            </div>
            <div
              className={`text-sm font-bold mt-1 ${
                tokenConfigured ? 'text-[#10B981]' : 'text-[#F0B90B]'
              }`}
            >
              {tokenConfigured
                ? tokenSource === 'custom'
                  ? isAr
                    ? 'مُعدّ من التطبيق'
                    : 'Custom Token'
                  : isAr
                    ? 'مُعدّ من الخادم'
                    : 'Server ENV'
                : isAr
                  ? 'غير مُعدّ'
                  : 'Not Configured'}
            </div>
            {tokenMasked && (
              <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate" dir="ltr">
                {tokenMasked}
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'حالة الإرسال والأعضاء' : 'Delivery & Members'}
            </div>
            <div
              className={`text-sm font-bold mt-1 ${
                tg.enabled ? 'text-[#10B981]' : 'text-slate-400'
              }`}
            >
              {tg.enabled
                ? isAr
                  ? 'مفعّل'
                  : 'Enabled'
                : isAr
                  ? 'متوقف مؤقتاً'
                  : 'Paused'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {isAr
                ? `${activeTargetsCount} وجهة إرسال نشطة`
                : `${activeTargetsCount} active target(s)`}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'رسائل اليوم' : "Today's Sent"}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
              {diagnostics?.telegramTodayCount ?? 0}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-400">
              {isAr ? 'آخر رسالة ناجحة' : 'Last Sent'}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-200 mt-1.5">
              {formatDateTime(diagnostics?.telegramLastSuccessAt || null, lang)}
            </div>
          </div>

          <div className="p-4 col-span-2 md:col-span-1">
            <div className="text-xs text-slate-400">
              {isAr ? 'قائمة الانتظار / الأخطاء' : 'Queue / Errors'}
            </div>
            <div className="text-xs text-slate-300 mt-1.5 truncate">
              {diagnostics?.telegramLastError ||
                `${isAr ? 'معلق:' : 'Queue:'} ${diagnostics?.telegramPendingQueue ?? 0}`}
            </div>
          </div>
        </section>
      )}

      {/* 2. World-Class Telegram Format Designer + Live Card & Message Studio */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] pb-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F0B90B] shrink-0" />
              <span>
                {isAr
                  ? 'استوديو تنسيق ومعاينة رسائل وبطاقات تيليجرام'
                  : 'Telegram Message & Card Formatting Studio'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAr
                ? 'معاينة فورية حية لبطاقة الشارت عالية الدقة + نص رسالة تيليجرام العربية المنسّقة قبل الإرسال.'
                : 'Real-time preview of both the HD candlestick PNG card and structured Telegram HTML message before dispatch.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {availableSymbols.length > 0 && (
              <select
                value={previewSymbol}
                onChange={(e) => {
                  setPreviewSymbol(e.target.value);
                  setPreviewNonce(Date.now());
                }}
                className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono"
              >
                <option value="">
                  {isAr ? 'أقوى إشارة حالية' : 'Top Live Signal'}
                </option>
                {availableSymbols.slice(0, 30).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setPreviewNonce(Date.now())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث المعاينة' : 'Refresh Preview'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left / Start: Live HD PNG + Live Formatted Telegram Bubble Preview */}
          <div className="xl:col-span-7 space-y-4">
            {/* Live PNG Card Preview */}
            <div className="rounded-xl overflow-hidden border border-[#1E2D47] bg-[#060A13]">
              <div className="flex items-center justify-between px-3 py-2 border-b border-[#1E2D47] text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <ImageIcon className="w-3.5 h-3.5 text-[#F0B90B]" />
                  <span>
                    {isAr
                      ? 'بطاقة الشارت والمستويات (HD PNG)'
                      : 'HD Candlestick & Levels Card (PNG)'}
                  </span>
                </span>
                <span className="font-mono text-[#F0B90B]">{activeSymbolName}</span>
              </div>
              <img
                src={previewImgSrc}
                alt="Telegram Signal Card Preview"
                className="w-full h-auto block"
              />
            </div>

            {/* Live Rendered Telegram Message Bubble Preview */}
            <div className="rounded-xl border border-[#1E2D47] bg-[#070E1A] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#1E2D47] bg-[#0A1324] text-xs">
                <div className="inline-flex items-center gap-2 font-bold text-white">
                  <MessageSquareText className="w-4 h-4 text-[#38BDF8]" />
                  <span>
                    {isAr
                      ? 'معاينة نص رسالة تيليجرام الحية'
                      : 'Live Formatted Telegram Message Preview'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  {(
                    [
                      ['active', isAr ? 'الوضع النشط' : 'Active Mode'],
                      ['caption', isAr ? 'وصف الصورة' : 'Photo Caption'],
                      ['full', isAr ? 'النص الكامل' : 'Full Message'],
                    ] as const
                  ).map(([tabKey, tabLabel]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setTextPreviewTab(tabKey)}
                      className={`px-2 py-1 rounded border whitespace-nowrap shrink-0 ${
                        textPreviewTab === tabKey
                          ? 'bg-[#162238] border-[#38BDF8]/60 text-white'
                          : 'bg-[#060A13] border-[#1E2D47] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tabLabel}
                    </button>
                  ))}
                  {textPreview && (
                    <span className="font-mono tabular-nums text-slate-400 ms-1">
                      {activeHtmlPreview.length}/
                      {textPreviewTab === 'full' ||
                      (textPreviewTab === 'active' &&
                        savedFormat.deliveryMode === 'text_only')
                        ? '4096'
                        : '1024'}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-4">
                <div className="max-w-xl rounded-xl bg-[#0F1B2E] border border-[#223554] p-3.5 text-xs text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                  {loadingTextPreview && !activeHtmlPreview ? (
                    <div className="text-slate-400 py-4 text-center">
                      {isAr ? 'جارٍ تجهيز معاينة الرسالة...' : 'Rendering preview...'}
                    </div>
                  ) : activeHtmlPreview ? (
                    renderTelegramHtmlNodes(activeHtmlPreview)
                  ) : (
                    <div className="text-slate-400">
                      {isAr ? 'معاينة غير متاحة.' : 'Preview unavailable.'}
                    </div>
                  )}
                </div>

                {savedFormat.includeBinanceButton !== false && (
                  <div className="max-w-xl mt-2">
                    <div className="w-full text-center py-2 px-3 rounded-lg bg-[#162742] border border-[#2A456E] text-xs font-semibold text-[#38BDF8]">
                      📈 {savedFormat.messageLanguage === 'en' ? 'Open' : 'فتح'}{' '}
                      {activeSymbolName} · Binance Spot
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right / End: Format Controls (Admin) OR Public Bot Link & Browser Push (Member Read-Only) */}
          {readOnly ? (
            <div className="xl:col-span-5 space-y-4">
              {/* Public Telegram Bot Connection Card (No tokens or private IDs) */}
              <div className="rounded-xl bg-[#070E1A] border border-[#1E2D47] p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-white flex items-center gap-2">
                    <Send className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span>
                      {isAr ? 'بوت تيليجرام للإشارات الفورية' : 'Telegram Signal Bot'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={fetchBotInfo}
                    disabled={loadingBotInfo}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E] text-[11px]"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingBotInfo ? 'animate-spin' : ''}`} />
                    <span>{isAr ? 'تحديث' : 'Refresh'}</span>
                  </button>
                </div>

                {botInfo?.ok && botInfo.botUsername ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2.5">
                    <div className="text-slate-300">
                      {isAr ? 'البوت الرسمي:' : 'Official Bot:'}{' '}
                      <span className="font-mono font-bold text-[#F0B90B]">
                        @{botInfo.botUsername}
                      </span>
                    </div>
                    {botInfo.botUrl && (
                      <a
                        href={botInfo.botUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40 font-semibold hover:bg-[#10B981]/25 whitespace-nowrap shrink-0"
                      >
                        <span>{isAr ? 'فتح البوت (/start)' : 'Open Bot (/start)'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="text-slate-400">
                    {isAr
                      ? 'خدمة تنبيهات تيليجرام تُدار من قِبل إدارة المنصة.'
                      : 'Telegram alerts are managed by the platform administrator.'}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr
                    ? 'يمكنك معاينة بطاقات الإشارة والرسائل بالوقت الفعلي أعلاه، كما يمكنك تفعيل إشعارات المتصفح والصوت لاستقبال الفرص فور ظهورها.'
                    : 'Preview live HD signal cards and formatted alerts in real time, and enable sound/browser alerts below for instant notifications.'}
                </p>
              </div>

              {/* Member In-App Sound & Browser Notifications */}
              <div className="rounded-xl bg-[#070E1A] border border-[#1E2D47] p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Volume2 className="w-4 h-4 text-[#3B82F6] shrink-0" />
                  <span>
                    {isAr ? 'إشعارات المتصفح والصوت الفورية' : 'In-App & Browser Notifications'}
                  </span>
                </div>
                <div className="space-y-2">
                  {onToggleSound && (
                    <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] cursor-pointer">
                      <span className="text-slate-200">
                        {isAr ? 'صوت التنبيه الفوري داخل المنصة' : 'In-App Alert Chime'}
                      </span>
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => onToggleSound(e.target.checked)}
                        className="accent-[#F0B90B]"
                      />
                    </label>
                  )}
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                    <span className="text-slate-300">
                      {isAr ? 'إشعارات المتصفح:' : 'Browser Push:'}{' '}
                      <strong
                        className={
                          notifPerm === 'granted'
                            ? 'text-[#10B981]'
                            : notifPerm === 'denied'
                              ? 'text-[#EF4444]'
                              : 'text-[#F0B90B]'
                        }
                      >
                        {notifPerm === 'granted'
                          ? isAr
                            ? 'مفعّلة'
                            : 'Granted'
                          : notifPerm === 'denied'
                            ? isAr
                              ? 'مرفوضة'
                              : 'Blocked'
                            : isAr
                              ? 'غير مفعّلة'
                              : 'Not Enabled'}
                      </strong>
                    </span>
                    {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={handleRequestBrowserNotif}
                        className="px-2.5 py-1 rounded bg-[#3B82F6] text-white font-semibold hover:bg-[#2563EB] whitespace-nowrap shrink-0"
                      >
                        {isAr ? 'تفعيل' : 'Allow'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
          <div className="xl:col-span-5 space-y-4">
            {/* 1-Click Format Presets */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-200">
                {isAr ? 'قوالب تنسيق جاهزة (بضغطة واحدة)' : 'One-Click Format Presets'}
              </div>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => applyFormatPreset('global_balanced')}
                  className={`text-start p-3 rounded-lg border transition-colors ${
                    savedFormat.deliveryMode === 'photo_and_caption' &&
                    savedFormat.cardTheme === 'obsidian_gold' &&
                    savedFormat.includeStrategyConfluence
                      ? 'bg-[#121D33] border-[#F0B90B]/60'
                      : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
                  }`}
                >
                  <div className="font-bold text-white">
                    {isAr
                      ? 'عالمي متوازن (صورة بطاقة + ملخص عربي منسّق)'
                      : 'Global Balanced (PNG Card + Arabic Summary)'}
                  </div>
                  <div className="text-slate-400 mt-0.5 text-[11px]">
                    {isAr
                      ? 'يبرز اسم العملة، النسبة بشكل واضح، الأهداف TP1–TP3، ومؤشرات السيولة.'
                      : 'Highlights pair lockup, prominent 24h %, TP1–TP3 ladder, and volume metrics.'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyFormatPreset('institutional_ar')}
                  className={`text-start p-3 rounded-lg border transition-colors ${
                    savedFormat.deliveryMode === 'photo_then_full_text' &&
                    savedFormat.cardTheme === 'emerald_pro'
                      ? 'bg-[#121D33] border-[#10B981]/60'
                      : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
                  }`}
                >
                  <div className="font-bold text-white">
                    {isAr
                      ? 'تقرير عربي مؤسسي كامل (صورة + رسالة تفصيلية)'
                      : 'Institutional Full Report (PNG + Detailed HTML)'}
                  </div>
                  <div className="text-slate-400 mt-0.5 text-[11px]">
                    {isAr
                      ? 'يرسل البطاقة البصرية ويتبعها بتحليل كامل وتفاصيل الأسباب والمخاطر.'
                      : 'Sends HD visual card followed by complete HTML breakdown & risk notes.'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyFormatPreset('fast_scalp')}
                  className={`text-start p-3 rounded-lg border transition-colors ${
                    savedFormat.cardTheme === 'terminal_slate' &&
                    !savedFormat.includeStrategyConfluence
                      ? 'bg-[#121D33] border-[#38BDF8]/60'
                      : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
                  }`}
                >
                  <div className="font-bold text-white">
                    {isAr
                      ? 'سكالبينغ سريع وموجز (الدخول والأهداف فقط)'
                      : 'Compact Fast Scalp (Entry & TP Matrix Only)'}
                  </div>
                  <div className="text-slate-400 mt-0.5 text-[11px]">
                    {isAr
                      ? 'تركيز فوري على السعر والنسبة ومستويات الدخول والوقف و TP1–TP3.'
                      : 'Focused snapshot on live price, %, Entry, Stop Loss, and TP1–TP3.'}
                  </div>
                </button>
              </div>
            </div>

            {/* Delivery Mode / Language / Card Theme / TP Display */}
            <div className="pt-3 border-t border-[#1E2D47] grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'طريقة التسليم' : 'Delivery Mode'}
                </label>
                <select
                  value={savedFormat.deliveryMode}
                  onChange={(e) =>
                    handleUpdateFormat({
                      deliveryMode: e.target.value as TelegramDeliveryMode,
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                >
                  <option value="photo_and_caption">
                    {isAr ? 'صورة بطاقة مع ملخص منسّق' : 'Photo Card + Caption'}
                  </option>
                  <option value="text_only">
                    {isAr ? 'نص عربي منسّق فقط (HTML)' : 'Formatted Text Only'}
                  </option>
                  <option value="photo_then_full_text">
                    {isAr ? 'صورة بطاقة ثم تقرير مفصّل' : 'Photo Card + Full Report'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'عرض الأهداف (TP)' : 'Targets Display'}
                </label>
                <select
                  value={savedFormat.tpDisplayMode || 'all_3'}
                  onChange={(e) =>
                    handleUpdateFormat({
                      tpDisplayMode: e.target.value as TelegramTpDisplayMode,
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                >
                  <option value="all_3">
                    {isAr ? 'كل الأهداف (TP1 + TP2 + TP3)' : 'All Targets (TP1–TP3)'}
                  </option>
                  <option value="tp1_tp2">
                    {isAr ? 'هدفان (TP1 + TP2 فقط)' : 'TP1 + TP2 Only'}
                  </option>
                  <option value="tp1_only">
                    {isAr ? 'الهدف الأول فقط (TP1)' : 'TP1 Only'}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'لغة الرسالة' : 'Message Language'}
                </label>
                <select
                  value={savedFormat.messageLanguage}
                  onChange={(e) =>
                    handleUpdateFormat({
                      messageLanguage: e.target.value as TelegramMessageLanguage,
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                >
                  <option value="ar">{isAr ? 'العربية فقط' : 'Arabic Only'}</option>
                  <option value="bilingual">
                    {isAr ? 'عربي + إنجليزي' : 'Bilingual (AR / EN)'}
                  </option>
                  <option value="en">{isAr ? 'الإنجليزية فقط' : 'English Only'}</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'سمة البطاقة' : 'Card Theme'}
                </label>
                <select
                  value={savedFormat.cardTheme}
                  onChange={(e) =>
                    handleUpdateFormat({
                      cardTheme: e.target.value as TelegramCardTheme,
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                >
                  <option value="obsidian_gold">Obsidian Gold</option>
                  <option value="emerald_pro">Emerald Pro</option>
                  <option value="terminal_slate">Terminal Slate</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'نمط قالب الإشعار (نظام الطبقات الثلاث)' : 'Signal Template Style (3-Layer System)'}
                </label>
                <select
                  value={savedFormat.templateStyle || 'detailed'}
                  onChange={(e) =>
                    handleUpdateFormat({
                      templateStyle: e.target.value as TelegramTemplateStyle,
                    })
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                >
                  <option value="detailed">
                    {isAr
                      ? 'مفصّل (3 طبقات كاملة: السعر + المؤشرات + التوافق + النصيحة)'
                      : 'Detailed (Full 3-Layer: Snapshot + Indicators + Advice)'}
                  </option>
                  <option value="compact">
                    {isAr
                      ? 'مختصر (3 طبقات سريعة: السعر + المستويات الافتراضية + النصيحة)'
                      : 'Compact (Fast 3-Layer: Snapshot + Simulated Levels + Advice)'}
                  </option>
                </select>
              </div>
            </div>

            {/* Custom Header Tag & Footer Note (drafted locally, persisted cleanly) */}
            <div className="pt-3 border-t border-[#1E2D47] space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'وسم الترويسة المخصص (Header Tag)' : 'Custom Header Tag'}
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={headerTagDraft}
                  onChange={(e) => setHeaderTagDraft(e.target.value)}
                  placeholder={isAr ? 'مثال: رادار السيولة الفوري' : 'e.g. Institutional Flow'}
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {isAr ? 'ملاحظة التذييل المخصصة (Footer Note)' : 'Custom Footer Note'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={footerNoteDraft}
                  onChange={(e) => setFooterNoteDraft(e.target.value)}
                  placeholder={
                    isAr ? 'مثال: التزام صارم بوقف الخسارة' : 'e.g. Strict risk management'
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateFormat(
                      {
                        customHeaderTag: headerTagDraft.trim(),
                        customFooterNote: footerNoteDraft.trim(),
                      },
                      isAr ? 'تم حفظ الترويسة والتذييل.' : 'Header & footer saved.'
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white border border-[#283B5E] font-semibold whitespace-nowrap shrink-0"
                >
                  {isAr ? 'حفظ الترويسة والتذييل' : 'Save Header & Footer'}
                </button>
                {formatSaveMsg && (
                  <span className="text-[11px] text-[#10B981]">{formatSaveMsg}</span>
                )}
              </div>
            </div>

            {/* Component Visibility Switches */}
            <div className="pt-3 border-t border-[#1E2D47] space-y-2 text-xs">
              <div className="font-bold text-slate-200 mb-1">
                {isAr ? 'تفضيلات ظهور الصفقة في الرسالة والبطاقة' : 'Trade Display Elements'}
              </div>
              {(
                [
                  [
                    'includeEntryExitMatrix',
                    isAr
                      ? 'مصفوفة الدخول والوقف والأهداف (Entry · SL · TP)'
                      : 'Entry / Stop Loss / TP Matrix',
                  ],
                  [
                    'includeWatchZone',
                    isAr
                      ? 'نطاق الدخول الذكي والقرب من الاختراق (Watch Zone)'
                      : 'Smart Watch Zone & Proximity Tag',
                  ],
                  [
                    'includeRiskRewardRatio',
                    isAr
                      ? 'نسبة العائد للمخاطرة (R:R Ratio)'
                      : 'Risk / Reward Ratio (R:R)',
                  ],
                  [
                    'includeIndicators',
                    isAr
                      ? 'المؤشرات وتدفق السيولة (RSI · BB · Vol · Buy%)'
                      : 'Indicators & Order-Flow Metrics',
                  ],
                  [
                    'includeStrategyConfluence',
                    isAr
                      ? 'ملخص توافق الاستراتيجيات (من 8 محركات)'
                      : '8-Engine Strategy Confluence',
                  ],
                  [
                    'includeRiskAndReasons',
                    isAr
                      ? 'سبب الظهور وعوامل المخاطر الفنية'
                      : 'Signal Reason & Technical Risks',
                  ],
                  [
                    'includeOutcomeReplies',
                    isAr
                      ? 'ردود تلقائية عند تحقق الأهداف أو الوقف (TP1–TP3 / SL)'
                      : 'Auto-Reply Updates When TP1–TP3 / SL Hits',
                  ],
                  [
                    'includeBinanceButton',
                    isAr ? 'زر فتح Binance Spot المباشر' : 'Direct Binance Spot Button',
                  ],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] cursor-pointer hover:border-[#283B5E]"
                >
                  <span className="text-slate-200">{label}</span>
                  <input
                    type="checkbox"
                    checked={savedFormat[field] !== false}
                    onChange={(e) => handleUpdateFormat({ [field]: e.target.checked })}
                    className="accent-[#F0B90B] shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>
          )}
        </div>
      </section>

      {/* 3. Telegram Connection Controls + Bot Token + Bot Members + Bot Discovery (Admin Only) */}
      {!readOnly && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Integration, Bot Token, Primary Chat ID & Bot Members */}
        <section className="lg:col-span-7 bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                {isAr
                  ? 'ربط البوت، التوكن، الشات آي دي والأعضاء'
                  : 'Bot Token, Chat ID, Members & Dispatch Rules'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'أدخل توكن البوت والشات آي دي الأساسي وأضف أعضاء أو قنوات البوت مع ضبط قواعد الإرسال.'
                  : 'Configure your Bot Token, primary Chat ID, bot members/channels, and dispatch rules.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    telegram: { ...tg, enabled: !tg.enabled },
                  })
                }
                className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  tg.enabled
                    ? 'bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/40'
                    : 'bg-[#10B981] text-[#060A13]'
                }`}
              >
                {tg.enabled
                  ? isAr
                    ? 'إيقاف التنبيهات'
                    : 'Pause Alerts'
                  : isAr
                    ? 'تفعيل التنبيهات'
                    : 'Enable Alerts'}
              </button>
            </div>
          </div>

          {/* Secure Write-Only Bot Token Panel */}
          <div className="rounded-xl bg-[#070D19] border border-[#1E2D47] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <KeyRound className="w-4 h-4 text-[#F0B90B] shrink-0" />
                <span>
                  {isAr ? 'توكن بوت تيليجرام (Bot Token)' : 'Telegram Bot Token'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {tokenConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] font-mono text-[11px]" dir="ltr">
                    <Shield className="w-3 h-3" />
                    {tokenMasked || 'Configured'}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-[#F0B90B]/15 border border-[#F0B90B]/40 text-[#F0B90B] text-[11px]">
                    {isAr ? 'بانتظار التوكن' : 'Token Required'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showTokenDraft ? 'text' : 'password'}
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  dir="ltr"
                  placeholder={
                    tokenConfigured
                      ? isAr
                        ? 'أدخل توكناً جديداً للاستبدال (مثال: 123456789:AAH...)'
                        : 'Paste a new Bot Token to replace current one...'
                      : '123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg ps-3 pe-9 py-2 text-white font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowTokenDraft((v) => !v)}
                  className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-white"
                  aria-label={showTokenDraft ? 'Hide token' : 'Show token'}
                >
                  {showTokenDraft ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveBotToken}
                disabled={savingToken || !tokenDraft.trim()}
                className="px-3.5 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] disabled:opacity-50 text-[#060A13] font-bold whitespace-nowrap shrink-0"
              >
                {savingToken
                  ? isAr
                    ? 'جارٍ التحقق...'
                    : 'Verifying...'
                  : isAr
                    ? 'حفظ والتحقق من التوكن'
                    : 'Verify & Save Token'}
              </button>

              {tokenSource === 'custom' && (
                <button
                  type="button"
                  onClick={handleClearCustomToken}
                  disabled={savingToken}
                  className="px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E] whitespace-nowrap shrink-0"
                >
                  {isAr ? 'حذف التوكن' : 'Clear Token'}
                </button>
              )}
            </div>

            {tokenFeedback && (
              <div
                className={`p-2.5 rounded-lg border flex items-center gap-2 ${
                  tokenFeedback.ok
                    ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                    : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
                }`}
              >
                {tokenFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{tokenFeedback.message}</span>
              </div>
            )}

            <div className="text-[11px] text-slate-400">
              {isAr
                ? 'أمان الخادم: يُختبر التوكن مباشرة مع Telegram ويُحفظ على الخادم فقط ولا يُعاد إرساله للمتصفح أو تخزينه في المتصفح.'
                : 'Server-Only Security: Bot Token is verified live via Telegram /getMe and stored strictly on the server—never returned to browsers or saved in localStorage.'}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الشات آي دي الأساسي (Primary Chat ID)' : 'Primary Authorized Chat ID'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="e.g. 123456789 or -1001234567890"
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الحد الأدنى للدرجة' : 'Min Score'}
              </label>
              <input
                type="number"
                min={40}
                max={99}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'التهدئة (دقيقة)' : 'Cooldown (min)'}
              </label>
              <input
                type="number"
                min={1}
                max={1440}
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'الحد الأقصى/ساعة' : 'Max Alerts / Hour'}
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={maxAlertsPerHour}
                onChange={(e) => setMaxAlertsPerHour(Number(e.target.value))}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>

            <div className="sm:col-span-3 flex items-end">
              <label className="w-full flex items-center gap-2.5 p-2.5 rounded-lg bg-[#060A13] border border-[#10B981]/40 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tg.highReliabilityOnly !== false}
                  onChange={(e) =>
                    onUpdateSettings({
                      telegram: { ...tg, highReliabilityOnly: e.target.checked },
                    })
                  }
                  className="accent-[#10B981] shrink-0"
                />
                <span>
                  <strong className="text-[#10B981]">
                    {isAr
                      ? 'فلتر الصفقات عالية الاعتمادية فقط'
                      : 'High-Reliability Verified Gate'}
                  </strong>
                  <span className="text-slate-400 ms-1.5">
                    {isAr
                      ? '(يستبعد الإشارات الضعيفة أو عالية المخاطر وR:R أقل من 1.4:1)'
                      : '(Blocks high-risk, false breakouts, & low R:R setups)'}
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* Bot Members & Channels Broadcasting List */}
          <div className="rounded-xl bg-[#070D19] border border-[#1E2D47] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Users className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span>
                  {isAr
                    ? 'أعضاء البوت والقنوات المستلمة (Broadcast Members)'
                    : 'Bot Members & Broadcast Channels'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {isAr
                  ? `${recipients.filter((r) => r.enabled).length} نشط / ${recipients.length} إجمالي`
                  : `${recipients.filter((r) => r.enabled).length} active / ${recipients.length} total`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                maxLength={48}
                value={newMemberLabel}
                onChange={(e) => setNewMemberLabel(e.target.value)}
                placeholder={isAr ? 'الاسم أو القناة (مثال: قناة VIP)' : 'Member name / Channel'}
                className="sm:col-span-5 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white"
              />
              <input
                type="text"
                dir="ltr"
                value={newMemberChatId}
                onChange={(e) => setNewMemberChatId(e.target.value)}
                placeholder="Chat ID (e.g. 987654321)"
                className="sm:col-span-4 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-white font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => handleAddMember()}
                disabled={!newMemberChatId.trim()}
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#38BDF8] hover:bg-[#0ea5e9] disabled:opacity-50 text-[#060A13] font-bold whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة عضو' : 'Add Member'}</span>
              </button>
            </div>

            {memberFeedback && (
              <div
                className={`p-2 rounded-lg border text-[11px] ${
                  memberFeedback.ok
                    ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                    : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
                }`}
              >
                {memberFeedback.message}
              </div>
            )}

            {recipients.length > 0 ? (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pe-1">
                {recipients.map((member) => (
                  <div
                    key={member.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                      member.enabled
                        ? 'bg-[#060A13] border-[#1E2D47]'
                        : 'bg-[#05080F] border-[#151F33] opacity-65'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{member.label}</div>
                      <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                        {member.chatId}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleMember(member.id)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                          member.enabled
                            ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                            : 'bg-[#162238] border-[#283B5E] text-slate-400'
                        }`}
                      >
                        {member.enabled
                          ? isAr
                            ? 'نشط'
                            : 'Active'
                          : isAr
                            ? 'موقوف'
                            : 'Paused'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTestMember(member)}
                        disabled={testingMemberId === member.id || !tokenConfigured}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#162238] hover:bg-[#1E2E4A] disabled:opacity-50 text-slate-200 border border-[#283B5E] text-[11px] whitespace-nowrap"
                      >
                        <Send className="w-3 h-3 text-[#F0B90B]" />
                        <span>
                          {testingMemberId === member.id
                            ? '...'
                            : isAr
                              ? 'اختبار'
                              : 'Test'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveMember(member.id)}
                        className="p-1 rounded bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/30"
                        aria-label="Remove member"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">
                {isAr
                  ? 'يمكنك إضافة أعضاء أو قنوات إضافية هنا أو بنقرة واحدة من قائمة المحادثات المكتشفة (/start) ليصل التنبيه للجميع تلقائياً.'
                  : 'Add team members, subscribers, or Telegram channels here—or click “Add Member” from Detected Chats—to broadcast signals automatically.'}
              </div>
            )}
          </div>

          {/* Dedicated Pre-Explosion / Pre-Breakout Telegram Alert Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                tg.preBreakoutOnlyMode
                  ? 'bg-[#F0B90B]/10 border-[#F0B90B]/60'
                  : 'bg-[#060A13] border-[#1E2D47] hover:border-[#283B5E]'
              }`}
            >
              <input
                type="checkbox"
                checked={Boolean(tg.preBreakoutOnlyMode)}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: {
                      ...tg,
                      preBreakoutOnlyMode: e.target.checked,
                      alertOnPreBreakout: e.target.checked
                        ? true
                        : tg.alertOnPreBreakout,
                    },
                  })
                }
                className="accent-[#F0B90B] mt-0.5 shrink-0"
              />
              <div>
                <div className="font-bold text-[#F0B90B]">
                  {isAr
                    ? '🔥 وضع تنبيهات ما قبل الانفجار فقط (Pre-Breakout Only)'
                    : '🔥 Pre-Breakout Only Alert Mode'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  {isAr
                    ? 'يُرسل فقط العملات في مرحلة «على وشك الانفجار» أو «زخم صاعد» قبل الانطلاق الفعلي لتقليل الضوضاء.'
                    : 'Dispatches Telegram alerts exclusively for Imminent Pre-Breakout & Building Momentum radar stages.'}
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                tg.alertOnPreBreakout !== false
                  ? 'bg-[#10B981]/[0.06] border-[#10B981]/40'
                  : 'bg-[#060A13] border-[#1E2D47]'
              }`}
            >
              <input
                type="checkbox"
                checked={tg.alertOnPreBreakout !== false}
                disabled={Boolean(tg.preBreakoutOnlyMode)}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: { ...tg, alertOnPreBreakout: e.target.checked },
                  })
                }
                className="accent-[#10B981] mt-0.5 shrink-0"
              />
              <div>
                <div className="font-bold text-white">
                  {isAr
                    ? 'تنبيه عند دخول مرحلة Pre-Breakout'
                    : 'Alert on Pre-Breakout Radar Entry'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  {isAr
                    ? 'يرسل بطاقة تيليجرام فورية فور دخول العملة نطاق ما قبل الانفجار مع مراعاة حارس البيتكوين.'
                    : 'Sends instant Telegram card as soon as a coin enters Pre-Breakout while respecting BTC Guard.'}
                </div>
              </div>
            </label>
          </div>

          {/* Unusual Volume Telegram Push Notifications Toggle */}
          <UnusualVolumeTelegramToggle
            enabled={settings.enableUnusualVolumeTelegram !== false}
            isAr={isAr}
            onChange={(checked) =>
              onUpdateSettings({
                enableUnusualVolumeTelegram: checked,
              })
            }
          />

          {/* Event Trigger Checkboxes */}
          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.alertOnNewStrong}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: { ...tg, alertOnNewStrong: e.target.checked },
                  })
                }
                className="accent-[#F0B90B]"
              />
              <span>
                {isAr ? 'عند ظهور مرشح قوي جديد' : 'On new strong candidate'}
              </span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.alertOnStateChange}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: { ...tg, alertOnStateChange: e.target.checked },
                  })
                }
                className="accent-[#F0B90B]"
              />
              <span>
                {isAr
                  ? 'عند تغير الحالة إلى اختراق مؤكد'
                  : 'On Watch → Confirmed transition'}
              </span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={tg.alertOnFailure}
                onChange={(e) =>
                  onUpdateSettings({
                    telegram: { ...tg, alertOnFailure: e.target.checked },
                  })
                }
                className="accent-[#F0B90B]"
              />
              <span>
                {isAr
                  ? 'تنبيهات تحذير فشل الاختراق'
                  : 'Failed breakout warning alerts'}
              </span>
            </label>
          </div>

          {/* Per-strategy toggles */}
          <div>
            <div className="text-xs text-slate-400 mb-2">
              {isAr
                ? 'الاستراتيجيات المفعّلة لإرسال التنبيهات:'
                : 'Strategies enabled for Telegram alerts:'}
            </div>
            <div className="flex flex-wrap gap-2">
              {STRATEGY_LABELS.map((st) => {
                const enabled = tg.enabledStrategies[st.id];
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        telegram: {
                          ...tg,
                          enabledStrategies: {
                            ...tg.enabledStrategies,
                            [st.id]: !enabled,
                          },
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs border whitespace-nowrap shrink-0 transition-colors ${
                      enabled
                        ? 'bg-[#162238] border-[#F0B90B]/60 text-white'
                        : 'bg-[#060A13] border-[#1E2D47] text-slate-500'
                    }`}
                  >
                    {isAr ? st.ar : st.en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#1E2D47]">
            <button
              type="button"
              onClick={handleSaveTelegram}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs whitespace-nowrap shrink-0"
            >
              {saving
                ? isAr
                  ? 'جارٍ الحفظ...'
                  : 'Saving...'
                : isAr
                  ? 'حفظ الإعدادات'
                  : 'Save Settings'}
            </button>

            <button
              type="button"
              onClick={handleTestTelegram}
              disabled={testing || dispatching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white border border-[#283B5E] text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>
                {testing
                  ? isAr
                    ? 'جارٍ الإرسال...'
                    : 'Sending...'
                  : isAr
                    ? 'اختبار الإرسال'
                    : 'Test Telegram'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDispatchEligible}
              disabled={dispatching || testing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#10B981] border border-[#10B981]/40 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                {dispatching
                  ? isAr
                    ? 'جارٍ الإرسال...'
                    : 'Dispatching...'
                  : isAr
                    ? 'إرسال المؤهلة الآن'
                    : 'Dispatch Eligible Now'}
              </span>
            </button>

            {!confirmGlobalReset ? (
              <button
                type="button"
                onClick={() => setConfirmGlobalReset(true)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#060A13] hover:bg-[#162238] text-slate-300 border border-[#1E2D47] text-xs whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span>
                  {isAr ? 'إعادة ضبط الإعدادات العالمية' : 'Reset Global Defaults'}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-[#060A13] border border-[#F0B90B]/50 rounded-lg px-2.5 py-1 text-xs">
                <span className="text-slate-200 whitespace-nowrap">
                  {isAr ? 'تأكيد الضبط العالمي؟' : 'Confirm reset?'}
                </span>
                <button
                  type="button"
                  onClick={handleGlobalReset}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#10B981] text-[#060A13] font-bold whitespace-nowrap"
                >
                  <Check className="w-3 h-3" />
                  <span>{isAr ? 'تأكيد' : 'Confirm'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmGlobalReset(false)}
                  className="px-2 py-1 rounded bg-[#162238] text-slate-300 whitespace-nowrap"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            )}
          </div>

          {saveMsg && <div className="text-xs text-[#10B981]">{saveMsg}</div>}

          {testResult && (
            <div
              className={`text-xs p-3 rounded-lg border flex items-center gap-2 ${
                testResult.ok
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                  : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </section>

        {/* Bot Discovery + Browser Notifications + Concise Setup Guide */}
        <section className="lg:col-span-5 space-y-4">
          {/* Bot Discovery */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <AlertTriangle className="w-4 h-4 text-[#F0B90B] shrink-0" />
                <span>
                  {isAr
                    ? 'تشخيص البوت واكتشاف Chat ID'
                    : 'Bot Verification & Chat ID Discovery'}
                </span>
              </div>
              <button
                type="button"
                onClick={fetchBotInfo}
                disabled={loadingBotInfo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E] whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingBotInfo ? 'animate-spin' : ''}`}
                />
                <span>{isAr ? 'فحص البوت' : 'Scan Bot'}</span>
              </button>
            </div>

            {botInfo?.ok && botInfo.botUsername ? (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2">
                <div className="text-slate-300">
                  {isAr ? 'البوت المرتبط:' : 'Connected Bot:'}{' '}
                  <span className="font-mono font-bold text-[#F0B90B]">
                    @{botInfo.botUsername}
                  </span>
                </div>
                {botInfo.botUrl && (
                  <a
                    href={botInfo.botUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40 font-semibold hover:bg-[#10B981]/25 whitespace-nowrap shrink-0"
                  >
                    <span>{isAr ? 'فتح البوت (/start)' : 'Open Bot (/start)'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ) : botInfo?.error ? (
              <div className="text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg px-3 py-2">
                {botInfo.error}
              </div>
            ) : null}

            {(diagnostics?.telegramLastError?.toLowerCase().includes('chat not found') ||
              testResult?.message?.toLowerCase().includes('chat not found')) && (
              <div className="bg-[#F0B90B]/10 border border-[#F0B90B]/40 rounded-lg p-3 text-[#FDE68A] leading-relaxed">
                {isAr
                  ? `افتح البوت ${botInfo?.botUsername ? `@${botInfo.botUsername}` : ''} واضغط Start (/start) ثم اضغط «فحص البوت» لاختيار معرفك.`
                  : `Open ${botInfo?.botUsername ? `@${botInfo.botUsername}` : 'the bot'} and send /start, then click Scan Bot.`}
              </div>
            )}

            {botInfo?.detectedChats && botInfo.detectedChats.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-slate-400">
                    {isAr
                      ? 'المحادثات المكتشفة (/start):'
                      : 'Detected /start chats:'}
                  </div>
                  {botInfo.detectedChats.some(
                    (c) =>
                      chatId.trim() !== c.chatId &&
                      !recipients.some((r) => r.chatId.trim() === c.chatId)
                  ) && (
                    <button
                      type="button"
                      onClick={handleAddAllDetectedMembers}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 text-[#38BDF8] border border-[#38BDF8]/40 text-[11px] font-semibold whitespace-nowrap"
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>{isAr ? 'إضافة الجميع كأعضاء' : 'Add All as Members'}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pe-1">
                  {botInfo.detectedChats.map((c) => {
                    const isPrimary = chatId.trim() === c.chatId;
                    const isMember = recipients.some((r) => r.chatId.trim() === c.chatId);
                    return (
                      <div
                        key={c.chatId}
                        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                          isPrimary || isMember
                            ? 'bg-[#10B981]/10 border-[#10B981]/50'
                            : 'bg-[#060A13] border-[#283B5E]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {c.label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                            {c.chatId} · {c.type}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSelectDetectedChat(c.chatId)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              isPrimary
                                ? 'bg-[#10B981] text-[#060A13] border-[#10B981]'
                                : 'bg-[#162238] hover:bg-[#1E2E4A] text-white border-[#283B5E]'
                            }`}
                          >
                            {isPrimary
                              ? isAr
                                ? 'أساسي ✓'
                                : 'Primary ✓'
                              : isAr
                                ? 'تعيين كأساسي'
                                : 'Set Primary'}
                          </button>

                          <button
                            type="button"
                            disabled={isMember}
                            onClick={() => handleAddMember(c.chatId, c.label)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              isMember
                                ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#38BDF8]'
                                : 'bg-[#0D1A2D] hover:bg-[#162B49] text-[#38BDF8] border-[#2A4975]'
                            }`}
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>
                              {isMember
                                ? isAr
                                  ? 'عضو مضاف ✓'
                                  : 'Added ✓'
                                : isAr
                                  ? 'إضافة كعضو'
                                  : 'Add Member'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="text-slate-400">
                {isAr
                  ? 'أرسل /start للبوت في تيليجرام (لك أو لأي عضو) ثم اضغط «فحص البوت» ليظهر المعرف وتضيفه بنقرة واحدة.'
                  : 'Have yourself or any member send /start to your bot, then click Scan Bot to detect and add them in one click.'}
              </div>
            )}
          </div>

          {/* Browser & Sound Notifications */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <Volume2 className="w-4 h-4 text-[#3B82F6] shrink-0" />
              <span>
                {isAr ? 'إشعارات المتصفح والصوت الفورية' : 'In-App & Browser Notifications'}
              </span>
            </div>
            <div className="space-y-2">
              {onToggleSound && (
                <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47] cursor-pointer">
                  <span className="text-slate-200">
                    {isAr ? 'صوت التنبيه الفوري داخل المنصة' : 'In-App Alert Chime'}
                  </span>
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => onToggleSound(e.target.checked)}
                    className="accent-[#F0B90B]"
                  />
                </label>
              )}
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                <span className="text-slate-300">
                  {isAr ? 'إشعارات المتصفح:' : 'Browser Push:'}{' '}
                  <strong
                    className={
                      notifPerm === 'granted'
                        ? 'text-[#10B981]'
                        : notifPerm === 'denied'
                          ? 'text-[#EF4444]'
                          : 'text-[#F0B90B]'
                    }
                  >
                    {notifPerm === 'granted'
                      ? isAr
                        ? 'مفعّلة'
                        : 'Granted'
                      : notifPerm === 'denied'
                        ? isAr
                          ? 'مرفوضة'
                          : 'Blocked'
                        : isAr
                          ? 'غير مفعّلة'
                          : 'Not Enabled'}
                  </strong>
                </span>
                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleRequestBrowserNotif}
                    className="px-2.5 py-1 rounded bg-[#3B82F6] text-white font-semibold hover:bg-[#2563EB] whitespace-nowrap shrink-0"
                  >
                    {isAr ? 'تفعيل' : 'Allow'}
                  </button>
                )}
              </div>
            </div>
            <div className="pt-2 border-t border-[#1E2D47] text-[11px] text-slate-400 leading-relaxed">
              {isAr
                ? 'أمان التوكن والخصوصية: توكن البوت يُخزّن حصرياً على الخادم ولا يُعاد إرساله للواجهة الأمامية (يظهر قناع مختصر فقط)، ويدعم الإرسال المتعدد لعدة أعضاء وقنوات بأمان.'
                : 'Security & Privacy: Bot Tokens stay strictly on the server (only masked previews are shown in UI), and broadcast delivery validates every Chat ID server-side.'}
            </div>
          </div>
        </section>
      </div>
      )}

      {/* 4. Alert History Log */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#F0B90B]" />
            <h3 className="text-base font-bold text-white">
              {isAr ? 'سجل التنبيهات والإشعارات' : 'Alert Management & Delivery Log'}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'بحث بالزوج...' : 'Search symbol...'}
                className="bg-[#060A13] border border-[#1E2D47] rounded-lg ps-8 pe-3 py-1.5 text-xs text-white"
              />
            </div>

            <select
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
              className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل الاستراتيجيات' : 'All Strategies'}</option>
              {STRATEGY_LABELS.map((s) => (
                <option key={s.id} value={s.id}>
                  {isAr ? s.ar : s.en}
                </option>
              ))}
            </select>

            <select
              value={deliveryFilter}
              onChange={(e) =>
                setDeliveryFilter(e.target.value as 'all' | 'sent' | 'failed')
              }
              className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="sent">{isAr ? 'تم الإرسال' : 'Telegram Sent'}</option>
              <option value="failed">{isAr ? 'لم يُرسل' : 'Not Sent'}</option>
            </select>

            {!readOnly && (
              <button
                type="button"
                onClick={onClearAlerts}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-slate-300 border border-[#283B5E] whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'مسح السجل' : 'Clear'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[920px]">
            <thead>
              <tr className="text-slate-400 border-b border-[#1E2D47]">
                <th className="py-2 text-start">{isAr ? 'التاريخ والوقت' : 'Timestamp'}</th>
                <th className="py-2 text-start">{isAr ? 'الزوج' : 'Pair'}</th>
                <th className="py-2 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                <th className="py-2 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                <th className="py-2 text-end">{isAr ? 'السعر' : 'Price'}</th>
                <th className="py-2 text-center">TF</th>
                <th className="py-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="py-2 text-start">Telegram</th>
                <th className="py-2 text-start">{isAr ? 'ملاحظات' : 'Notes'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152036]">
              {filteredAlerts.map((a) => (
                <tr key={a.id} className="hover:bg-[#131E34]">
                  <td className="py-2 font-mono tabular-nums text-slate-400">
                    {formatDateTime(a.timestamp, lang)}
                  </td>
                  <td className="py-2 font-bold text-white">{a.symbol}</td>
                  <td className="py-2 text-slate-300">{a.strategy}</td>
                  <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                    {a.score}
                  </td>
                  <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                    {a.price ? `$${formatPrice(a.price)}` : '—'}
                  </td>
                  <td className="py-2 text-center font-mono text-slate-300">
                    {a.timeframe}
                  </td>
                  <td className="py-2 text-slate-200">{a.statusAtAlert}</td>
                  <td className="py-2">
                    {a.telegramSent ? (
                      <span className="text-[#10B981]">✓ {isAr ? 'أُرسل' : 'Sent'}</span>
                    ) : a.rateLimited ? (
                      <span className="text-[#F0B90B]">
                        {isAr ? 'حد الساعة' : 'Rate Cap'}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {isAr ? 'محلي / غير مرسل' : 'Logged only'}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-slate-400 max-w-xs truncate">
                    {readOnly ? a.reasonSummary : (a.errorMessage || a.reasonSummary)}
                  </td>
                </tr>
              ))}
              {filteredAlerts.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    {isAr
                      ? 'لا توجد تنبيهات مسجلة بعد.'
                      : 'No alerts logged yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Signal Transition History */}
      {signalHistory.length > 0 && (
        <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-3">
            {isAr ? 'سجل تغير حالة الإشارات' : 'Historical Signal State Transitions'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {signalHistory.slice(0, 12).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between py-2 px-3 rounded-lg bg-[#060A13] border border-[#1E2D47]"
              >
                <div>
                  <span className="font-bold text-white">{s.symbol}</span>
                  <span className="text-slate-400 mx-1.5">
                    {s.previousStatus} → {s.status}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[#F0B90B]">{s.score}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
