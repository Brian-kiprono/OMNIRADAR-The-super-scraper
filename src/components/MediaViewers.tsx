import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Music,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../constants/categories';
import type { CollectedItem, MediaVideo } from '../types/omniradar';
import {
  summarizeCollectionForEasyReading,
  summarizeSingleItemForEasyReading,
} from '../utils/easyRead';
import { formatTimestamp } from './StatusText';

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackClassName = '',
  iconClassName = 'w-5 h-5 text-slate-400',
  kind = 'image',
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  kind?: 'image' | 'site';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed || !isSafeHttpUrl(src)) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 ${fallbackClassName}`}
        aria-hidden="true"
      >
        {kind === 'site' ? <Globe className={iconClassName} /> : <ImageIcon className={iconClassName} />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export interface VideoDisplayItem extends MediaVideo {
  itemTitle?: string;
  itemUrl?: string;
}

export function SafeVideoPlayer({ video }: { video: VideoDisplayItem }) {
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const safeSrc = isSafeHttpUrl(video.url) ? video.url : '';
  const safeItemUrl = isSafeHttpUrl(video.itemUrl) ? video.itemUrl : safeSrc;

  if (!safeSrc) return null;

  if (video.kind === 'video') {
    return (
      <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1522] flex flex-col">
        <div className="aspect-video bg-slate-950 flex items-center justify-center">
          <video
            src={safeSrc}
            poster={video.poster && isSafeHttpUrl(video.poster) ? video.poster : undefined}
            controls
            preload="metadata"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="p-3 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
            {video.title || video.itemTitle || 'Video clip'}
          </span>
          {safeItemUrl && (
            <a
              href={safeItemUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1522] flex flex-col">
      <div className="relative aspect-video bg-slate-950 overflow-hidden">
        {embedLoaded ? (
          <iframe
            src={safeSrc}
            title={video.title || video.itemTitle || 'Embedded video'}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            className="w-full h-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEmbedLoaded(true)}
            className="w-full h-full relative group flex items-center justify-center focus:outline-none"
          >
            {video.poster && isSafeHttpUrl(video.poster) ? (
              <ResilientImage
                src={video.poster}
                alt={video.title || video.itemTitle || 'Video preview'}
                className="w-full h-full object-cover opacity-80 group-hover:opacity-95 transition-opacity"
                fallbackClassName="w-full h-full bg-slate-900"
              />
            ) : (
              <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                <Film className="w-10 h-10 text-slate-600" />
              </div>
            )}
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/35 group-hover:bg-slate-950/20 transition-colors">
              <span className="w-12 h-12 rounded-full bg-sky-600 group-hover:bg-sky-500 text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </span>
              <span className="px-2.5 py-1 rounded-md bg-slate-950/80 text-white text-xs font-medium">
                Play Video
              </span>
            </span>
          </button>
        )}
      </div>
      <div className="p-3 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
          {video.title || video.itemTitle || 'Embedded Video'}
        </span>
        {safeItemUrl && (
          <a
            href={safeItemUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Open</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}

export function extractItemMedia(item: CollectedItem) {
  const nd = item.normalized_data || {};
  const imageSet = new Set<string>();
  if (typeof nd.image_url === 'string' && isSafeHttpUrl(nd.image_url)) imageSet.add(nd.image_url);
  if (Array.isArray(nd.media_images)) {
    for (const u of nd.media_images) {
      if (typeof u === 'string' && isSafeHttpUrl(u)) imageSet.add(u);
    }
  }

  const videos: MediaVideo[] = Array.isArray(nd.media_videos)
    ? nd.media_videos.filter((v: any) => v && typeof v.url === 'string' && isSafeHttpUrl(v.url))
    : [];

  const audio: string[] = Array.isArray(nd.media_audio)
    ? nd.media_audio.filter((a: any) => typeof a === 'string' && isSafeHttpUrl(a))
    : [];

  const fullContent =
    (typeof nd.full_content === 'string' && nd.full_content.trim()) ||
    item.summary ||
    '';

  return {
    images: Array.from(imageSet),
    videos,
    audio,
    fullContent,
  };
}

export function ImageLightbox({
  image,
  onClose,
}: {
  image: { url: string; itemTitle?: string; itemUrl?: string } | null;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {image && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-4"
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {image.itemTitle || 'Scraped Image'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {image.itemUrl && isSafeHttpUrl(image.itemUrl) && (
                  <a
                    href={image.itemUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 rounded-lg"
                  >
                    <span>Visit Page</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close image preview"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-slate-100 dark:bg-[#080D15] flex items-center justify-center max-h-[75vh] overflow-hidden p-4">
              <img
                src={image.url}
                alt={image.itemTitle || 'Scraped image preview'}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ItemDetailModal({
  item,
  onClose,
  onToggleSaved,
  initialMode = 'easy',
}: {
  item: CollectedItem | null;
  onClose: () => void;
  onToggleSaved?: (item: CollectedItem) => void;
  initialMode?: 'easy' | 'full';
}) {
  const [readMode, setReadMode] = useState<'easy' | 'full'>(initialMode);

  useEffect(() => {
    setReadMode(initialMode);
  }, [item?.id, initialMode]);

  if (!item) return null;
  const media = extractItemMedia(item);
  const easy = summarizeSingleItemForEasyReading(item);
  const categoryLabel = CATEGORY_LABELS[item.module_slug] || item.module_slug.replace(/_/g, ' ');

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/75 backdrop-blur-[2px] p-4 overflow-y-auto"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 6 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl my-auto max-h-[90vh] flex flex-col"
        >
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span>{item.source_name || 'Watched Website'}</span>
                <span aria-hidden="true"> · </span>
                <span>{categoryLabel}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">{formatTimestamp(item.published_at || item.last_seen_at)}</span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{item.title}</h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onToggleSaved && (
                <button
                  type="button"
                  onClick={() => onToggleSaved(item)}
                  aria-label="Bookmark item"
                  className={`p-2 rounded-lg border transition-colors ${
                    item.is_saved
                      ? 'border-sky-500/60 text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-500/10'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Bookmark className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close details"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto px-6 py-5 space-y-5">
            {/* Easy Read vs Full Details Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B111B] border border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReadMode('easy')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    readMode === 'easy'
                      ? 'bg-white dark:bg-[#111927] text-sky-700 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Easy Read Summary</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReadMode('full')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    readMode === 'full'
                      ? 'bg-white dark:bg-[#111927] text-sky-700 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Full Scraped Text</span>
                </button>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {readMode === 'easy'
                  ? 'Short, simple key points for fast reading'
                  : 'Complete text & scraped media'}
              </span>
            </div>

            {(item.price_numeric !== null ||
              item.normalized_data?.salary ||
              item.availability ||
              item.author ||
              item.location) && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B111B] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                {item.price_numeric !== null && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Price: </span>
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {item.currency || 'USD'} {item.price_numeric.toFixed(2)}
                    </span>
                  </div>
                )}
                {item.normalized_data?.salary && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Salary: </span>
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                      {item.normalized_data.salary}
                    </span>
                  </div>
                )}
                {item.availability && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Status: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{item.availability}</span>
                  </div>
                )}
                {item.author && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">By: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{item.author}</span>
                  </div>
                )}
                {item.location && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Location: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{item.location}</span>
                  </div>
                )}
              </div>
            )}

            {readMode === 'easy' ? (
              <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-sky-950/15 border border-sky-200/80 dark:border-sky-500/30 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                    In Simple Words
                  </div>
                  <p className="text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed font-medium">
                    {easy.quickSentence}
                  </p>
                </div>
                {easy.bullets.length > 1 && (
                  <div className="space-y-1.5 pt-2 border-t border-sky-200/60 dark:border-sky-500/20">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Key Points
                    </div>
                    <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                      {easy.bullets.map((bullet, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              media.fullContent && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Extracted Content</h4>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {media.fullContent}
                  </p>
                </div>
              )
            )}

            {media.images.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Scraped Images ({media.images.length})
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {media.images.map((imgUrl, idx) => (
                    <a
                      key={idx}
                      href={imgUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 hover:border-sky-500 transition-colors"
                    >
                      <ResilientImage
                        src={imgUrl}
                        alt={`${item.title} image ${idx + 1}`}
                        className="w-full h-full object-cover"
                        fallbackClassName="w-full h-full"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {media.videos.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Videos Found ({media.videos.length})
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {media.videos.map((v, idx) => (
                    <SafeVideoPlayer
                      key={idx}
                      video={{ ...v, itemTitle: item.title, itemUrl: item.canonical_url }}
                    />
                  ))}
                </div>
              </div>
            )}

            {media.audio.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Audio & Podcasts ({media.audio.length})
                </h4>
                <div className="space-y-2">
                  {media.audio.map((audioUrl, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111B] space-y-2"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <Music className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">{audioUrl}</span>
                      </div>
                      <audio controls preload="none" src={audioUrl} className="w-full h-9" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              Checked {item.observation_count}x
            </span>
            <div className="flex items-center gap-2">
              {isSafeHttpUrl(item.canonical_url) && (
                <a
                  href={item.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
                >
                  <span>Visit Original Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export function EasySummaryModal({
  isOpen,
  title,
  items,
  onClose,
  onDownloadEasyFile,
}: {
  isOpen: boolean;
  title: string;
  items: CollectedItem[];
  onClose: () => void;
  onDownloadEasyFile?: () => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen && canSpeak) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  }, [isOpen, canSpeak]);

  if (!isOpen) return null;

  const digest = summarizeCollectionForEasyReading(items, title);

  const toggleReadAloud = () => {
    if (!canSpeak) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const speechText = [
      digest.heading,
      digest.intro,
      ...digest.highlights,
      ...digest.itemSummaries
        .slice(0, 8)
        .map((s, idx) => `Item ${idx + 1}: ${s.title}. ${s.headlineFact ? `${s.headlineFact}. ` : ''}${s.quickSentence}`),
    ].join('. ');
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.rate = 0.96;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 dark:bg-black/75 backdrop-blur-[2px] p-4 overflow-y-auto"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 6 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          data-testid="easy-summary-modal"
          className="w-full max-w-3xl bg-white dark:bg-[#111927] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl my-auto max-h-[90vh] flex flex-col"
        >
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Easy-to-Read Summary</span>
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                {digest.heading}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canSpeak && items.length > 0 && (
                <button
                  type="button"
                  onClick={toggleReadAloud}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speaking ? 'Stop Reading' : 'Read Aloud'}</span>
                </button>
              )}
              {onDownloadEasyFile && items.length > 0 && (
                <button
                  type="button"
                  onClick={onDownloadEasyFile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white dark:text-slate-950 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save Easy-Read</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close easy summary"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto px-6 py-5 space-y-5">
            {/* Plain-English Overview Card */}
            <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-500/30 space-y-2.5">
              <p className="text-[15px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                {digest.intro}
              </p>
              {digest.highlights.length > 0 && (
                <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                  {digest.highlights.map((h, i) => (
                    <li key={i} className="leading-relaxed">
                      {h}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {digest.itemSummaries.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
                No collected items to summarize yet. Run a check first to read simple bullet summaries here.
              </div>
            ) : (
              <div className="space-y-3">
                {digest.itemSummaries.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111B] space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono-tabular font-semibold text-sky-700 dark:text-sky-300">
                            #{idx + 1}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{entry.website}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{entry.category}</span>
                        </div>
                        <h4 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          {entry.title}
                        </h4>
                      </div>
                      {entry.headlineFact && (
                        <span className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                          {entry.headlineFact}
                        </span>
                      )}
                    </div>

                    <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                      {entry.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="leading-relaxed">
                          {b}
                        </li>
                      ))}
                    </ul>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-3">
                        {entry.detailsList.map((d, dIdx) => (
                          <span key={dIdx}>
                            <strong>{d.label}:</strong> {d.value}
                          </span>
                        ))}
                      </div>
                      {isSafeHttpUrl(entry.url) && (
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-semibold hover:underline"
                        >
                          <span>Open Link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              Showing {digest.itemSummaries.length} of {digest.totalItems} saved items
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Done Reading
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

