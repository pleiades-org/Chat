import React, { useState, useEffect } from 'react';

// ==================== Types ====================
export interface LinkMetadata {
    url: string;
    title?: string;
    description?: string;
    image?: string;
    siteName?: string;
    favicon?: string;
    type?: 'website' | 'video' | 'article' | 'image';
    videoUrl?: string;
    twitterCard?: string;
}

interface LinkEmbedProps {
    url: string;
    compact?: boolean;
}

// ==================== URL Detection Utilities ====================
const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export function extractUrls(content: string): string[] {
    const matches = content.match(URL_REGEX);
    return matches ? [...new Set(matches)] : [];
}

export function isImageUrl(url: string): boolean {
    return /\.(gif|jpg|jpeg|png|webp|svg)([\?#].*)?$/i.test(url);
}

export function isVideoUrl(url: string): boolean {
    return /\.(mp4|webm|mov|avi)([\?#].*)?$/i.test(url);
}

/** Image URL including Giphy/Tenor (for gallery detection). */
export function isImageOrGifUrl(url: string): boolean {
    return isImageUrl(url) || /giphy\.com|tenor\.com/i.test(url);
}

export type MediaItemFromContent = { type: 'image'; url: string } | { type: 'video'; url: string; thumbnailUrl?: string };

/** Extract all media URLs from message content for gallery display. */
export function getMediaItemsFromContent(content: string): MediaItemFromContent[] {
    const urls = extractUrls(content);
    const items: MediaItemFromContent[] = [];
    for (const url of urls) {
        if (isImageOrGifUrl(url)) {
            items.push({ type: 'image', url });
            continue;
        }
        if (isVideoUrl(url)) {
            items.push({ type: 'video', url });
            continue;
        }
        const yt = isYouTubeUrl(url);
        if (yt.isYouTube && yt.videoId) {
            items.push({
                type: 'video',
                url,
                thumbnailUrl: `https://img.youtube.com/vi/${yt.videoId}/hqdefault.jpg`,
            });
        }
    }
    return items;
}

// YouTube detection
export function isYouTubeUrl(url: string): { isYouTube: boolean; videoId?: string } {
    // Standard YouTube URL
    const standardMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/)([a-zA-Z0-9_-]{11})/);
    if (standardMatch) {
        return { isYouTube: true, videoId: standardMatch[1] };
    }
    // YouTube Shorts
    const shortsMatch = url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) {
        return { isYouTube: true, videoId: shortsMatch[1] };
    }
    return { isYouTube: false };
}

// Twitter/X detection
export function isTwitterUrl(url: string): boolean {
    return extractTwitterData(url) !== null;
}

// Twitch detection
export function isTwitchUrl(url: string): { isTwitch: boolean; type?: 'clip' | 'video' | 'channel'; id?: string } {
    const clipMatch = url.match(/clips\.twitch\.tv\/([a-zA-Z0-9_-]+)/);
    if (clipMatch) {
        return { isTwitch: true, type: 'clip', id: clipMatch[1] };
    }
    const videoMatch = url.match(/twitch\.tv\/videos\/(\d+)/);
    if (videoMatch) {
        return { isTwitch: true, type: 'video', id: videoMatch[1] };
    }
    const channelMatch = url.match(/twitch\.tv\/([a-zA-Z0-9_]+)(?:$|\/)/);
    if (channelMatch && !['videos', 'clips', 'about'].includes(channelMatch[1])) {
        return { isTwitch: true, type: 'channel', id: channelMatch[1] };
    }
    return { isTwitch: false };
}

// Spotify detection
export function isSpotifyUrl(url: string): { isSpotify: boolean; type?: string; id?: string } {
    const match = url.match(/open\.spotify\.com\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/);
    if (match) {
        return { isSpotify: true, type: match[1], id: match[2] };
    }
    return { isSpotify: false };
}

// GitHub detection
export function isGitHubUrl(url: string): boolean {
    return /github\.com\/[\w-]+\/[\w.-]+/.test(url);
}

// Steam detection
export function isSteamUrl(url: string): { isSteam: boolean; appId?: string } {
    const match = url.match(/store\.steampowered\.com\/app\/(\d+)/);
    if (match) {
        return { isSteam: true, appId: match[1] };
    }
    return { isSteam: false };
}

// ==================== Metadata Fetching ====================
// Since we're client-side, we'll use a proxy or direct CORS-enabled services
// For now, we'll use a combination of favicon extraction and Open Graph extraction via a proxy

// Get favicon URL for a domain
function getFaviconUrl(url: string): string {
    try {
        const domain = new URL(url).hostname;
        // Google's favicon service
        return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
    } catch {
        return '';
    }
}

// Get site name from URL
function getSiteName(url: string): string {
    try {
        const hostname = new URL(url).hostname;
        // Remove www. and extract the main domain name
        const name = hostname.replace(/^www\./, '').split('.')[0];
        return name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
        return '';
    }
}

// Cache for metadata to avoid repeated requests
const metadataCache = new Map<string, LinkMetadata>();

function scrollExpandedEmbedIntoView(element: HTMLElement | null) {
    if (!element) return;

    const rect = element.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const padding = 12;
    const fullyVisible = rect.top >= padding && rect.bottom <= viewportHeight - padding;

    if (fullyVisible) return;

    const block: ScrollLogicalPosition = rect.height <= viewportHeight ? 'center' : 'start';
    element.scrollIntoView({
        behavior: 'smooth',
        block,
        inline: 'nearest',
    });
}

// Fetch metadata for a URL using various methods
async function fetchMetadata(url: string): Promise<LinkMetadata> {
    // Check cache first
    if (metadataCache.has(url)) {
        return metadataCache.get(url)!;
    }

    const metadata: LinkMetadata = {
        url,
        favicon: getFaviconUrl(url),
        siteName: getSiteName(url),
    };

    // Handle special platforms with known patterns
    const youtube = isYouTubeUrl(url);
    if (youtube.isYouTube && youtube.videoId) {
        metadata.type = 'video';
        metadata.image = `https://img.youtube.com/vi/${youtube.videoId}/maxresdefault.jpg`;
        metadata.siteName = 'YouTube';
        metadata.videoUrl = `https://www.youtube.com/embed/${youtube.videoId}`;
        metadata.title = 'YouTube Video'; // Will be enhanced if we can fetch OG data
        metadataCache.set(url, metadata);
        return metadata;
    }

    const twitch = isTwitchUrl(url);
    if (twitch.isTwitch) {
        metadata.siteName = 'Twitch';
        if (twitch.type === 'clip') {
            metadata.type = 'video';
            metadata.videoUrl = `https://clips.twitch.tv/embed?clip=${twitch.id}&parent=${window.location.hostname}`;
        } else if (twitch.type === 'video') {
            metadata.type = 'video';
            metadata.videoUrl = `https://player.twitch.tv/?video=${twitch.id}&parent=${window.location.hostname}`;
        }
        metadataCache.set(url, metadata);
        return metadata;
    }

    const spotify = isSpotifyUrl(url);
    if (spotify.isSpotify && spotify.type && spotify.id) {
        metadata.siteName = 'Spotify';
        metadata.type = 'website';
        // Spotify embed URL
        metadata.videoUrl = `https://open.spotify.com/embed/${spotify.type}/${spotify.id}?theme=0`;
        metadataCache.set(url, metadata);
        return metadata;
    }

    // For other URLs, try to fetch OG metadata using a CORS proxy
    // Note: In production, you'd want your own proxy server
    try {
        // Using a public CORS proxy (for demo - in production use your own)
        // Since direct fetch won't work due to CORS, we'll use basic metadata
        // For a full implementation, you'd use a backend service

        // Basic metadata extraction from URL patterns
        if (isGitHubUrl(url)) {
            metadata.siteName = 'GitHub';
            const parts = url.match(/github\.com\/([\w-]+)\/([\w.-]+)/);
            if (parts) {
                metadata.title = `${parts[1]}/${parts[2]}`;
                metadata.image = `https://opengraph.githubassets.com/1/${parts[1]}/${parts[2]}`;
            }
        }

        const steam = isSteamUrl(url);
        if (steam.isSteam && steam.appId) {
            metadata.siteName = 'Steam';
            // Steam header images follow a predictable pattern
            metadata.image = `https://cdn.akamai.steamstatic.com/steam/apps/${steam.appId}/header.jpg`;
        }

        if (isTwitterUrl(url)) {
            metadata.siteName = 'X (Twitter)';
            metadata.type = 'article';
        }

    } catch (error) {
        console.error('Error fetching metadata:', error);
    }

    metadataCache.set(url, metadata);
    return metadata;
}

// ==================== Embed Components ====================

// YouTube Embed
function YouTubeEmbed({ videoId }: { videoId: string }) {
    const [isPlaying, setIsPlaying] = useState(false);
    const [isTheater, setIsTheater] = useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);
    const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;

    useEffect(() => {
        if (!isTheater) return;
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                scrollExpandedEmbedIntoView(containerRef.current);
            });
        });
    }, [isTheater]);

    return (
        <div
            ref={containerRef}
            className={`link-embed flex flex-col overflow-hidden border border-oled-border shadow-lg transition-all duration-300 border-l-4 border-l-red-600 bg-white/[0.03] ${isTheater ? 'w-full max-w-full' : 'max-w-lg'
                }`}
        >
            {/* Media Area */}
            <div
                className={`relative w-full aspect-video bg-black ${!isPlaying ? 'cursor-pointer group' : ''}`}
                onClick={() => !isPlaying && setIsPlaying(true)}
            >
                {!isPlaying ? (
                    <>
                        <img
                            src={thumbnailUrl}
                            alt="YouTube video thumbnail"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                                // Fallback to standard quality if maxres doesn't exist
                                (e.target as HTMLImageElement).src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
                            }}
                        />
                        <div className="absolute inset-0 bg-black/30 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                            <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                                <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M8 5v14l11-7z" />
                                </svg>
                            </div>
                        </div>
                    </>
                ) : (
                    <iframe
                        src={`https://www.youtube.com/embed/${videoId}?autoplay=1`}
                        className="absolute inset-0 w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                    />
                )}
            </div>

            {/* Footer with Theater Toggle */}
            <div className="flex items-center justify-between px-3 py-2 bg-white/[0.02] border-t border-oled-border/50 text-xs text-text-muted">
                <div className="flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z" />
                    </svg>
                    <span className="font-medium text-text-secondary">YouTube</span>
                </div>

                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        setIsTheater(!isTheater);
                    }}
                    className="flex items-center gap-1.5 hover:text-text-primary transition-colors group/btn"
                >
                    <span>{isTheater ? 'Exit Theater' : 'Theater Mode'}</span>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        {isTheater ? (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        ) : (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                        )}
                    </svg>
                </button>
            </div>
        </div>
    );
}

// Spotify Embed
function SpotifyEmbed({ type, id }: { type: string; id: string }) {
    const [isExpanded, setIsExpanded] = useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);
    const supportsTrackListExpansion = type !== 'track';
    const collapsedHeight = type === 'track' ? 80 : 152;
    const expandedHeight = type === 'track' ? 80 : 420;
    const embedHeight = supportsTrackListExpansion && isExpanded ? expandedHeight : collapsedHeight;

    useEffect(() => {
        if (!isExpanded) return;
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                scrollExpandedEmbedIntoView(containerRef.current);
            });
        });
    }, [isExpanded]);

    return (
        <div
            ref={containerRef}
            className={`link-embed flex flex-col overflow-hidden border border-oled-border shadow-lg transition-all duration-300 border-l-4 border-l-[#1DB954] bg-white/[0.03] ${isExpanded ? 'w-full max-w-full' : 'max-w-md'
                }`}
        >
            <div className="p-1 bg-black/20">
                <iframe
                    src={`https://open.spotify.com/embed/${type}/${id}?theme=0`}
                    width="100%"
                    height={embedHeight}
                    allow="encrypted-media"
                    className="rounded-lg transition-all duration-300"
                />
            </div>

            {supportsTrackListExpansion && (
                <div className="flex items-center justify-between px-3 py-2 bg-white/[0.02] border-t border-oled-border/50 text-xs text-text-muted">
                    <div className="flex items-center gap-1.5">
                        <svg className="w-4 h-4 text-[#1DB954]" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M12 0C5.373 0 0 5.373 0 12c0 6.628 5.373 12 12 12s12-5.372 12-12C24 5.373 18.627 0 12 0Zm5.503 17.326a.748.748 0 0 1-1.029.247c-2.819-1.721-6.365-2.11-10.539-1.157a.75.75 0 1 1-.334-1.462c4.569-1.044 8.488-.597 11.654 1.336a.75.75 0 0 1 .248 1.036Zm1.468-3.267a.936.936 0 0 1-1.287.309c-3.228-1.984-8.149-2.56-11.968-1.4a.937.937 0 1 1-.545-1.793c4.364-1.325 9.791-.685 13.494 1.591a.938.938 0 0 1 .306 1.293Zm.126-3.4c-3.871-2.298-10.258-2.51-13.954-1.39a1.125 1.125 0 1 1-.654-2.152c4.245-1.288 11.302-1.038 15.757 1.606a1.125 1.125 0 1 1-1.149 1.936Z" />
                        </svg>
                        <span className="font-medium text-text-secondary">Spotify</span>
                    </div>

                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsExpanded(!isExpanded);
                        }}
                        className="flex items-center gap-1.5 hover:text-text-primary transition-colors group/btn"
                    >
                        <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {isExpanded ? (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 15l-7-7-7 7" />
                            ) : (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 9l7 7 7-7" />
                            )}
                        </svg>
                    </button>
                </div>
            )}
        </div>
    );
}

// Twitch Embed
function TwitchEmbed({ twitchData }: { twitchData: { type?: 'clip' | 'video' | 'channel'; id?: string } }) {
    const { type, id } = twitchData;
    const parent = window.location.hostname;
    const [isTheater, setIsTheater] = useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);

    let embedUrl = '';
    if (type === 'clip') {
        embedUrl = `https://clips.twitch.tv/embed?clip=${id}&parent=${parent}`;
    } else if (type === 'video') {
        embedUrl = `https://player.twitch.tv/?video=${id}&parent=${parent}`;
    } else if (type === 'channel') {
        embedUrl = `https://player.twitch.tv/?channel=${id}&parent=${parent}`;
    }

    const contentLabel = type === 'clip' ? 'Clip' : type === 'video' ? 'Video' : 'Channel';

    useEffect(() => {
        if (!isTheater) return;
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                scrollExpandedEmbedIntoView(containerRef.current);
            });
        });
    }, [isTheater]);

    return (
        <div
            ref={containerRef}
            className={`link-embed flex flex-col overflow-hidden border border-oled-border shadow-lg transition-all duration-300 border-l-4 border-l-[#9146FF] bg-white/[0.03] ${isTheater ? 'w-full max-w-full' : 'max-w-lg'
                }`}
        >
            <div className="relative w-full aspect-video bg-black">
                <iframe
                    src={embedUrl}
                    className="absolute inset-0 w-full h-full"
                    allowFullScreen
                />
            </div>

            <div className="flex items-center justify-between px-3 py-2 bg-white/[0.02] border-t border-oled-border/50 text-xs text-text-muted">
                <div className="flex items-center gap-1.5">
                    <svg className="w-4 h-4 text-[#9146FF]" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M2 0 0 5.333v16h5.333V24l5.333-2.667H16L24 13.333V0H2zm19.333 12L17.333 16H12l-4.667 2.667V16H2.667V2.667h18.666V12z" />
                        <path d="M10.667 6.667H13.333V12H10.667zM16 6.667H18.667V12H16z" />
                    </svg>
                    <span className="font-medium text-text-secondary">Twitch {contentLabel}</span>
                </div>

                <button
                    onClick={(e) => {
                        e.stopPropagation();
                        setIsTheater(!isTheater);
                    }}
                    className="flex items-center gap-1.5 hover:text-text-primary transition-colors"
                    aria-label={isTheater ? 'Exit theater mode' : 'Enable theater mode'}
                >
                    <span>{isTheater ? 'Exit Theater' : 'Theater Mode'}</span>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        {isTheater ? (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        ) : (
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                        )}
                    </svg>
                </button>
            </div>
        </div>
    );
}

// Twitter/X Embed - Custom styled embed matching app theme
interface TwitterEmbedData {
    tweetId: string;
    username?: string;
    canonicalUrl: string;
}

function extractTwitterData(url: string): TwitterEmbedData | null {
    try {
        const parsed = new URL(url);
        const hostname = parsed.hostname.replace(/^www\./, '').toLowerCase();
        const isTwitterFamilyHost =
            hostname.endsWith('twitter.com') ||
            hostname.endsWith('x.com') ||
            hostname.endsWith('fixupx.com') ||
            hostname.endsWith('fxtwitter.com') ||
            hostname.endsWith('vxtwitter.com');
        if (!isTwitterFamilyHost) {
            return null;
        }

        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length === 0) return null;

        const statusIndex = parts.findIndex((segment) => segment.toLowerCase() === 'status');
        if (statusIndex === -1 || !parts[statusIndex + 1]) return null;

        const tweetId = parts[statusIndex + 1];
        if (!/^\d+$/.test(tweetId)) return null;

        // Handle both /{username}/status/{id} and /i/status/{id} style URLs.
        const usernameCandidate = parts[0]?.toLowerCase();
        const username = usernameCandidate && usernameCandidate !== 'i' ? parts[0] : undefined;
        const canonicalUrl = username
            ? `https://x.com/${username}/status/${tweetId}`
            : `https://x.com/i/status/${tweetId}`;

        return { tweetId, username, canonicalUrl };
    } catch {
        return null;
    }
}

type TwitterMedia = { url: string; type: 'photo' | 'video' | 'gif'; videoUrls?: string[] };
type TwitterTweetData = {
    text?: string;
    authorName?: string;
    authorHandle?: string;
    authorAvatar?: string;
    media?: TwitterMedia[];
    timestamp?: string;
};

const twitterEmbedCache = new Map<string, TwitterTweetData>();

function isBlockedTwitterMediaHost(videoUrl: string): boolean {
    try {
        const host = new URL(videoUrl).hostname.replace(/^www\./, '').toLowerCase();
        return host.endsWith('video.twimg.com') || host.endsWith('twimg.com');
    } catch {
        return false;
    }
}

function isLikelyTwitterRedirectHost(videoUrl: string): boolean {
    try {
        const host = new URL(videoUrl).hostname.replace(/^www\./, '').toLowerCase();
        return (
            host.endsWith('d.fxtwitter.com') ||
            host.endsWith('fxtwitter.com') ||
            host.endsWith('fixupx.com') ||
            host.endsWith('vxtwitter.com') ||
            host.endsWith('twitter.com') ||
            host.endsWith('x.com')
        );
    } catch {
        return false;
    }
}

// Custom Twitter embed with app-consistent styling and inline video playback
function TwitterEmbed({ url }: { url: string }) {
    const [loading, setLoading] = useState(true);
    const [tweetData, setTweetData] = useState<TwitterTweetData | null>(null);
    const [imageError, setImageError] = useState(false);
    const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
    const [isExpanded, setIsExpanded] = useState(false);
    const [isVideoPlaying, setIsVideoPlaying] = useState(false);
    const [videoSourceIndex, setVideoSourceIndex] = useState(0);
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const twitterData = extractTwitterData(url);
    const isFirefox = typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);

    useEffect(() => {
        if (!twitterData) return;

        let isMounted = true;
        const cacheKey = twitterData.canonicalUrl;

        const cached = twitterEmbedCache.get(cacheKey);
        if (cached) {
            setTweetData(cached);
            setLoading(false);
            return () => {
                isMounted = false;
            };
        }

        const fetchTweet = async () => {
            try {
                // Resolve tweet metadata through same-origin API to avoid browser CORS proxy failures.
                const embedApiParams = new URLSearchParams({ tweetId: twitterData.tweetId });
                if (twitterData.username) {
                    embedApiParams.set('username', twitterData.username);
                }
                const embedResponse = await fetch(`/api/twitter-embed?${embedApiParams.toString()}`);
                const embedPayload = embedResponse.ok ? await embedResponse.json() : null;
                const fxData = embedPayload?.success ? embedPayload.fxData : null;

                if (fxData?.tweet && isMounted) {
                    const tweet = fxData.tweet;
                    const mediaItems: TwitterMedia[] = [];

                    const getVideoCandidates = (videoUrl: string | undefined, videoIndex: number): string[] => {
                        const candidates = new Set<string>();

                        // Firefox ETP commonly blocks redirected Twitter CDN media.
                        // Avoid known redirect-style hosts there and fall back to "View on X".
                        if (!isFirefox) {
                            if (twitterData.username) {
                                candidates.add(
                                    videoIndex === 1
                                        ? `https://d.fxtwitter.com/${twitterData.username}/status/${twitterData.tweetId}`
                                        : `https://d.fxtwitter.com/${twitterData.username}/status/${twitterData.tweetId}/video/${videoIndex}`
                                );
                            } else {
                                candidates.add(
                                    videoIndex === 1
                                        ? `https://d.fxtwitter.com/i/status/${twitterData.tweetId}`
                                        : `https://d.fxtwitter.com/i/status/${twitterData.tweetId}/video/${videoIndex}`
                                );
                            }
                        }

                        if (videoUrl && /^https?:\/\//i.test(videoUrl)) {
                            // Avoid direct Twitter CDN media URLs; Firefox ETP/ORB frequently blocks them.
                            if (!isBlockedTwitterMediaHost(videoUrl) && (!isFirefox || !isLikelyTwitterRedirectHost(videoUrl))) {
                                candidates.add(videoUrl);
                            }
                        }

                        return [...candidates];
                    };

                    // Process media from FxTwitter response
                    // The API provides direct video URLs but they're Twitter CDN URLs that block CORS
                    if (tweet.media?.all && Array.isArray(tweet.media.all)) {
                        let videoIndex = 0;
                        tweet.media.all.forEach((media: any) => {
                            if (media.type === 'photo') {
                                mediaItems.push({
                                    url: media.url,
                                    type: 'photo'
                                });
                            } else if (media.type === 'video' || media.type === 'gif') {
                                videoIndex++;
                                mediaItems.push({
                                    url: media.thumbnail_url || media.url,
                                    type: media.type,
                                    videoUrls: getVideoCandidates(media.url, videoIndex),
                                });
                            }
                        });
                    }

                    // Fallback to individual media arrays if 'all' doesn't exist
                    if (mediaItems.length === 0) {
                        if (tweet.media?.videos && Array.isArray(tweet.media.videos)) {
                            tweet.media.videos.forEach((video: any, index: number) => {
                                mediaItems.push({
                                    url: video.thumbnail_url,
                                    type: 'video',
                                    videoUrls: getVideoCandidates(video.url, index + 1),
                                });
                            });
                        }
                        if (tweet.media?.photos && Array.isArray(tweet.media.photos)) {
                            tweet.media.photos.forEach((photo: any) => {
                                mediaItems.push({
                                    url: photo.url,
                                    type: 'photo'
                                });
                            });
                        }
                    }

                    const resolvedTweetData: TwitterTweetData = {
                        text: tweet.text,
                        authorName: tweet.author?.name,
                        authorHandle: tweet.author?.screen_name || twitterData.username || 'x',
                        authorAvatar: tweet.author?.avatar_url?.replace('_normal', '_bigger'),
                        media: mediaItems.length > 0 ? mediaItems : undefined,
                        timestamp: tweet.created_at,
                    };
                    twitterEmbedCache.set(cacheKey, resolvedTweetData);
                    setTweetData(resolvedTweetData);
                    setLoading(false);
                    return;
                }

                const syndicationData = embedPayload?.success ? embedPayload.syndicationData : null;

                if (syndicationData && isMounted) {
                    const data = syndicationData;
                    const mediaItems: TwitterMedia[] = [];
                    const seenUrls = new Set<string>();

                    // Check for photos
                    if (data.photos && data.photos.length > 0) {
                        data.photos.forEach((photo: any) => {
                            if (!seenUrls.has(photo.url)) {
                                mediaItems.push({ url: photo.url, type: 'photo' });
                                seenUrls.add(photo.url);
                            }
                        });
                    }

                    // Check for video - use d.fxtwitter.com for direct media access
                    if (data.video && data.video.poster) {
                        if (!seenUrls.has(data.video.poster)) {
                            const directVideoUrl = twitterData.username
                                ? `https://d.fxtwitter.com/${twitterData.username}/status/${twitterData.tweetId}`
                                : `https://d.fxtwitter.com/i/status/${twitterData.tweetId}`;
                            mediaItems.push({
                                url: data.video.poster,
                                type: 'video',
                                videoUrls: isFirefox ? [] : [directVideoUrl],
                            });
                            seenUrls.add(data.video.poster);
                        }
                    }

                    const resolvedTweetData: TwitterTweetData = {
                        text: data.text,
                        authorName: data.user?.name,
                        authorHandle: data.user?.screen_name || twitterData.username || 'x',
                        authorAvatar: data.user?.profile_image_url_https?.replace('_normal', '_bigger'),
                        media: mediaItems.length > 0 ? mediaItems : undefined,
                        timestamp: data.created_at,
                    };
                    twitterEmbedCache.set(cacheKey, resolvedTweetData);
                    setTweetData(resolvedTweetData);
                    setLoading(false);
                    return;
                }

                if (isMounted) {
                    const minimalTweetData: TwitterTweetData = {
                        authorHandle: twitterData.username || 'x',
                    };
                    twitterEmbedCache.set(cacheKey, minimalTweetData);
                    setTweetData(minimalTweetData);
                    setLoading(false);
                }
            } catch {
                if (isMounted) {
                    const minimalTweetData: TwitterTweetData = {
                        authorHandle: twitterData.username || 'x',
                    };
                    twitterEmbedCache.set(cacheKey, minimalTweetData);
                    setTweetData(minimalTweetData);
                    setLoading(false);
                }
            }
        };

        fetchTweet();

        return () => {
            isMounted = false;
        };
    }, [twitterData?.canonicalUrl, twitterData?.tweetId, twitterData?.username]);

    // Reset video state when media index changes
    useEffect(() => {
        setIsVideoPlaying(false);
        setVideoSourceIndex(0);
    }, [currentMediaIndex]);

    const handleNextMedia = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (tweetData?.media) {
            setCurrentMediaIndex((prev) => (prev + 1) % tweetData.media!.length);
        }
    };

    const handlePrevMedia = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (tweetData?.media) {
            setCurrentMediaIndex((prev) => (prev - 1 + tweetData.media!.length) % tweetData.media!.length);
        }
    };

    const handleVideoPlay = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setIsVideoPlaying(true);
        // Use setTimeout to ensure the video element is rendered before playing
        setTimeout(() => {
            videoRef.current?.play().catch(() => {
                setIsVideoPlaying(false);
            });
        }, 0);
    };

    if (!twitterData) {
        return null;
    }

    const currentMedia = tweetData?.media?.[currentMediaIndex];
    const currentVideoUrl = currentMedia?.videoUrls?.[videoSourceIndex];
    const hasPlayableVideo = (currentMedia?.type === 'video' || currentMedia?.type === 'gif') && !!currentVideoUrl;
    const isGif = currentMedia?.type === 'gif';
    const tweetUrl = twitterData.canonicalUrl;

    return (
        <div className="link-embed block max-w-md bg-white/[0.03] border-l-4 border-l-[#1DA1F2] border border-oled-border overflow-hidden hover:border-accent/50 transition-all group shadow-lg">
            {loading ? (
                <div className="p-4 animate-pulse">
                    <div className="flex items-center gap-3 mb-3">
                        <div className="w-10 h-10 bg-oled-border rounded-full" />
                        <div className="flex-1">
                            <div className="w-24 h-4 bg-oled-border rounded mb-1" />
                            <div className="w-16 h-3 bg-oled-border rounded" />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <div className="w-full h-4 bg-oled-border rounded" />
                        <div className="w-3/4 h-4 bg-oled-border rounded" />
                    </div>
                    <div className="mt-3 w-full h-40 bg-oled-border rounded-lg" />
                </div>
            ) : (
                <>
                    <a
                        href={tweetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block p-4 pb-2 hover:bg-white/[0.02] transition-colors"
                    >
                        {/* Header */}
                        <div className="flex items-center gap-3 mb-3">
                            {tweetData?.authorAvatar && !imageError ? (
                                <img
                                    src={tweetData.authorAvatar}
                                    alt={`${tweetData.authorName || tweetData.authorHandle || twitterData.username || 'X user'} avatar`}
                                    className="w-10 h-10 rounded-full flex-shrink-0 object-cover"
                                    onError={() => setImageError(true)}
                                />
                            ) : (
                                <div className="w-10 h-10 bg-[#1DA1F2]/20 rounded-full flex items-center justify-center flex-shrink-0">
                                    <svg className="w-5 h-5 text-[#1DA1F2]" viewBox="0 0 24 24" fill="currentColor">
                                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                                    </svg>
                                </div>
                            )}
                            <div className="flex-1 min-w-0">
                                <p className="text-text-primary font-semibold truncate">
                                    {tweetData?.authorName || tweetData?.authorHandle || twitterData.username || 'X User'}
                                </p>
                                <p className="text-text-secondary text-sm">@{tweetData?.authorHandle || twitterData.username || 'x'}</p>
                            </div>
                            <svg className="w-5 h-5 text-[#1DA1F2] flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                            </svg>
                        </div>

                        {/* Tweet Content */}
                        {tweetData?.text && (
                            <div className="relative">
                                <p className={`text-text-primary text-sm leading-relaxed mb-2 ${isExpanded ? '' : 'line-clamp-4'}`}>
                                    {tweetData.text}
                                </p>
                                {tweetData.text.length > 150 && (
                                    <button
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setIsExpanded(!isExpanded);
                                        }}
                                        className="text-xs text-accent hover:underline mb-2 -mt-1 block"
                                    >
                                        {isExpanded ? 'Show less' : 'Show more'}
                                    </button>
                                )}
                            </div>
                        )}
                    </a>

                    {/* Media Carousel */}
                    {tweetData?.media && tweetData.media.length > 0 && (
                        <div className="relative group/media">
                            <div className="w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
                                {/* Video Player */}
                                {hasPlayableVideo && isVideoPlaying ? (
                                    <video
                                        ref={videoRef}
                                        src={currentVideoUrl}
                                        poster={currentMedia.url}
                                        controls={!isGif}
                                        autoPlay
                                        loop={isGif}
                                        muted={isGif}
                                        playsInline
                                        className="w-full h-full object-contain"
                                        onClick={(e) => e.stopPropagation()}
                                        onError={(e) => {
                                            e.stopPropagation();
                                            if (!currentMedia?.videoUrls) return;
                                            const nextIndex = videoSourceIndex + 1;
                                            if (nextIndex < currentMedia.videoUrls.length) {
                                                setVideoSourceIndex(nextIndex);
                                            } else {
                                                setIsVideoPlaying(false);
                                            }
                                        }}
                                    />
                                ) : (
                                    <>
                                        <img
                                            src={currentMedia?.url}
                                            alt="Media preview from linked X post"
                                            className="w-full h-full object-cover"
                                            loading="lazy"
                                        />
                                        {(currentMedia?.type === 'video' || currentMedia?.type === 'gif') && (
                                            <div
                                                className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors hover:bg-black/40 cursor-pointer"
                                                onClick={hasPlayableVideo ? handleVideoPlay : undefined}
                                            >
                                                <div className="flex flex-col items-center gap-2">
                                                    <div className="w-16 h-16 bg-[#1DA1F2] rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform">
                                                        <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                                                            <path d="M8 5v14l11-7z" />
                                                        </svg>
                                                    </div>
                                                    {hasPlayableVideo ? (
                                                        <span className="text-white text-xs font-medium bg-black/50 px-2 py-1 rounded">
                                                            {isGif ? 'Click to play GIF' : 'Click to play'}
                                                        </span>
                                                    ) : (
                                                        <a
                                                            href={tweetUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-white text-xs font-medium bg-black/50 px-2 py-1 rounded hover:bg-black/70 transition-colors"
                                                            onClick={(e) => e.stopPropagation()}
                                                        >
                                                            Watch on X
                                                        </a>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>

                            {/* Navigation Controls */}
                            {tweetData.media.length > 1 && !isVideoPlaying && (
                                <>
                                    <button
                                        onClick={handlePrevMedia}
                                        aria-label="Previous media item"
                                        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-black/50 hover:bg-black/70 rounded-full flex items-center justify-center text-white opacity-0 group-hover/media:opacity-100 transition-opacity"
                                    >
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                        </svg>
                                    </button>
                                    <button
                                        onClick={handleNextMedia}
                                        aria-label="Next media item"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-black/50 hover:bg-black/70 rounded-full flex items-center justify-center text-white opacity-0 group-hover/media:opacity-100 transition-opacity"
                                    >
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                        </svg>
                                    </button>

                                    {/* Pagination Dots */}
                                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                                        {tweetData.media.map((_, idx) => (
                                            <div
                                                key={idx}
                                                className={`w-1.5 h-1.5 rounded-full transition-colors ${idx === currentMediaIndex ? 'bg-[#1DA1F2]' : 'bg-white/50'
                                                    }`}
                                            />
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* Footer */}
                    <a
                        href={tweetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block px-4 py-2 flex items-center gap-2 text-xs text-text-muted border-t border-oled-border/50 hover:bg-white/[0.02] transition-colors"
                    >
                        <span>View on X</span>
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                    </a>
                </>
            )}
        </div>
    );
}


// Generic Link Embed Card
function GenericEmbed({ metadata }: { metadata: LinkMetadata }) {
    const [imageError, setImageError] = useState(false);

    return (
        <a
            href={metadata.url}
            target="_blank"
            rel="noopener noreferrer"
            className="link-embed block max-w-md bg-white/[0.03] border-l-4 border-l-accent border border-oled-border overflow-hidden hover:border-accent/50 transition-all group shadow-lg"
        >
            {/* Image Preview */}
            {metadata.image && !imageError && (
                <div className="relative w-full aspect-video bg-oled-bg overflow-hidden">
                    <img
                        src={metadata.image}
                        alt={metadata.title ? `${metadata.title} preview image` : 'Linked page preview image'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={() => setImageError(true)}
                    />
                </div>
            )}

            {/* Content */}
            <div className="p-3">
                {/* Site Info */}
                <div className="flex items-center gap-2 mb-1.5">
                    {metadata.favicon && (
                        <img src={metadata.favicon} alt="" className="w-4 h-4 rounded" />
                    )}
                    <span className="text-xs text-text-secondary font-medium">
                        {metadata.siteName || new URL(metadata.url).hostname}
                    </span>
                </div>

                {/* Title */}
                {metadata.title && (
                    <h4 className="font-medium text-accent group-hover:underline line-clamp-2 mb-1">
                        {metadata.title}
                    </h4>
                )}

                {/* Description */}
                {metadata.description && (
                    <p className="text-sm text-text-secondary line-clamp-2">
                        {metadata.description}
                    </p>
                )}

                {/* URL */}
                {!metadata.title && (
                    <p className="text-sm text-accent group-hover:underline truncate">
                        {metadata.url}
                    </p>
                )}
            </div>
        </a>
    );
}

// ==================== Main LinkEmbed Component ====================
export default function LinkEmbed({ url, compact = false }: LinkEmbedProps) {
    const [metadata, setMetadata] = useState<LinkMetadata | null>(null);
    const [loading, setLoading] = useState(true);
    const twitterData = extractTwitterData(url);
    const resolvedUrl = twitterData?.canonicalUrl || url;

    useEffect(() => {
        let isMounted = true;

        async function loadMetadata() {
            setLoading(true);
            const data = await fetchMetadata(resolvedUrl);
            if (isMounted) {
                setMetadata(data);
                setLoading(false);
            }
        }

        loadMetadata();

        return () => {
            isMounted = false;
        };
    }, [resolvedUrl]);

    // Loading state
    if (loading) {
        return (
            <div className="max-w-md bg-white/[0.03] border border-oled-border rounded-lg p-3 animate-pulse">
                <div className="flex items-center gap-2 mb-2">
                    <div className="w-4 h-4 bg-oled-border rounded" />
                    <div className="w-20 h-3 bg-oled-border rounded" />
                </div>
                <div className="w-full h-4 bg-oled-border rounded mb-2" />
                <div className="w-3/4 h-3 bg-oled-border rounded" />
            </div>
        );
    }

    if (!metadata) {
        return null;
    }

    // Check for special embeds
    const youtube = isYouTubeUrl(resolvedUrl);
    if (youtube.isYouTube && youtube.videoId) {
        return (
            <div className="mt-1">
                <YouTubeEmbed videoId={youtube.videoId} />
            </div>
        );
    }

    const spotify = isSpotifyUrl(resolvedUrl);
    if (spotify.isSpotify && spotify.type && spotify.id) {
        return (
            <div className="mt-1">
                <SpotifyEmbed type={spotify.type} id={spotify.id} />
            </div>
        );
    }

    const twitch = isTwitchUrl(resolvedUrl);
    if (twitch.isTwitch && twitch.type && twitch.id) {
        return (
            <div className="mt-1">
                <TwitchEmbed twitchData={twitch} />
            </div>
        );
    }

    // Twitter/X embed
    if (isTwitterUrl(resolvedUrl)) {
        return (
            <div className="mt-1">
                <TwitterEmbed url={resolvedUrl} />
            </div>
        );
    }

    // Generic embed for other URLs
    if (compact) {
        return (
            <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-accent hover:underline"
            >
                {metadata.favicon && (
                    <img src={metadata.favicon} alt="" className="w-4 h-4 rounded" />
                )}
                <span>{metadata.title || metadata.siteName || resolvedUrl}</span>
                <svg className="w-3 h-3 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
            </a>
        );
    }

    return (
        <div className="mt-2">
                <GenericEmbed metadata={metadata} />
        </div>
    );
}

// ==================== Inline Link Styling (for text links) ====================
export function InlineLink({ url, children }: { url: string; children: React.ReactNode }) {
    const favicon = getFaviconUrl(url);

    return (
        <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline break-all"
        >
            <img src={favicon} alt="" className="w-3.5 h-3.5 rounded flex-shrink-0" />
            {children}
        </a>
    );
}
