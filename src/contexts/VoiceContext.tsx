import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useReducers } from '../hooks/useDb';

interface PeerData {
    peerId: bigint;
    stream: MediaStream;
}

type VoiceQuality = 'low' | 'balanced' | 'high';
type VoiceInputMode = 'voice_activity' | 'push_to_talk';

interface VoiceContextType {
    localStream: MediaStream | null;
    peers: PeerData[];
    currentChannelId: bigint | null;
    isMuted: boolean;
    isDeafened: boolean;
    isVideoEnabled: boolean;
    isScreenSharing: boolean;
    mediaError: string | null;
    voiceQuality: VoiceQuality;
    inputMode: VoiceInputMode;
    pushToTalkKey: string;
    isPushToTalkActive: boolean;
    micSensitivity: number;
    audioInputDevices: MediaDeviceInfo[];
    audioOutputDevices: MediaDeviceInfo[];
    videoInputDevices: MediaDeviceInfo[];
    selectedAudioInputDeviceId: string | null;
    selectedAudioOutputDeviceId: string | null;
    selectedVideoInputDeviceId: string | null;
    joinChannel: (channelId: bigint) => void;
    leaveChannel: () => void;
    toggleMute: () => Promise<void>;
    toggleDeafen: () => void;
    toggleVideo: () => Promise<void>;
    toggleScreenShare: () => Promise<void>;
    setAudioInputDevice: (deviceId: string) => Promise<void>;
    setAudioOutputDevice: (deviceId: string) => Promise<void>;
    setVideoInputDevice: (deviceId: string) => Promise<void>;
    setVoiceQuality: (quality: VoiceQuality) => Promise<void>;
    setInputMode: (mode: VoiceInputMode) => void;
    setPushToTalkKey: (code: string) => void;
    setMicSensitivity: (value: number) => void;
}

interface PeerSignal {
    type: 'offer' | 'answer';
    sdp: string;
}

interface PeerEntry {
    peerId: bigint;
    pc: RTCPeerConnection;
    remoteStream: MediaStream;
    isInitiator: boolean;
    channelId: bigint;
}

const VoiceContext = createContext<VoiceContextType | undefined>(undefined);

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
const STORED_VOICE_CHANNEL_KEY = 'voice_channel_id';
const STORED_VOICE_QUALITY_KEY = 'voice_quality';
const STORED_VOICE_INPUT_MODE_KEY = 'voice_input_mode';
const STORED_PUSH_TO_TALK_KEY_KEY = 'voice_push_to_talk_key';
const STORED_MIC_SENSITIVITY_KEY = 'voice_mic_sensitivity';

function isPeerSignal(value: unknown): value is PeerSignal {
    if (!value || typeof value !== 'object') return false;
    const signal = value as { type?: unknown; sdp?: unknown };
    return (signal.type === 'offer' || signal.type === 'answer') && typeof signal.sdp === 'string';
}

function getErrorMessage(err: unknown): string {
    if (err instanceof Error) return err.message;
    return 'Unknown media error';
}

async function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === 'complete') return;

    await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => {
            pc.removeEventListener('icegatheringstatechange', onStateChange);
            resolve();
        }, 2500);

        const onStateChange = () => {
            if (pc.iceGatheringState !== 'complete') return;
            window.clearTimeout(timeout);
            pc.removeEventListener('icegatheringstatechange', onStateChange);
            resolve();
        };

        pc.addEventListener('icegatheringstatechange', onStateChange);
    });
}

function GlobalAudioPlayer({
    stream,
    peerId,
    outputDeviceId,
    isDeafened,
}: {
    stream: MediaStream;
    peerId: bigint;
    outputDeviceId: string | null;
    isDeafened: boolean;
}) {
    const ref = useRef<HTMLAudioElement>(null);

    useEffect(() => {
        const audio = ref.current;
        if (!audio) return;

        audio.srcObject = stream;
        audio.muted = isDeafened;
        void audio.play().catch(() => {
            // Autoplay can fail before any user gesture.
        });

        return () => {
            if (audio.srcObject === stream) {
                audio.srcObject = null;
            }
        };
    }, [isDeafened, stream]);

    useEffect(() => {
        const audio = ref.current;
        if (!audio || !outputDeviceId) return;

        const sinkAudio = audio as HTMLAudioElement & {
            setSinkId?: (sinkId: string) => Promise<void>;
        };

        if (!sinkAudio.setSinkId) return;

        void sinkAudio.setSinkId(outputDeviceId).catch((err: unknown) => {
            console.warn(`[Voice] Failed to set output device for peer ${peerId.toString()}:`, err);
        });
    }, [outputDeviceId, peerId]);

    return <audio ref={ref} autoPlay playsInline />;
}

export function VoiceProvider({ children }: { children: ReactNode }) {
    const [voiceStates] = useTable(tables.voiceState);
    const [signalMessages] = useTable(tables.signalMessage);
    const [users] = useTable(tables.user);

    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remoteStreams, setRemoteStreams] = useState<Map<bigint, MediaStream>>(new Map());
    const [isMuted, setIsMuted] = useState(false);
    const [isDeafened, setIsDeafened] = useState(false);
    const [isVideoEnabled, setIsVideoEnabled] = useState(false);
    const [isScreenSharing, setIsScreenSharing] = useState(false);
    const [mediaError, setMediaError] = useState<string | null>(null);
    const [voiceQuality, setVoiceQualityState] = useState<VoiceQuality>(() => {
        const stored = localStorage.getItem(STORED_VOICE_QUALITY_KEY);
        if (stored === 'low' || stored === 'balanced' || stored === 'high') {
            return stored;
        }
        return 'balanced';
    });
    const [inputMode, setInputModeState] = useState<VoiceInputMode>(() => {
        const stored = localStorage.getItem(STORED_VOICE_INPUT_MODE_KEY);
        return stored === 'push_to_talk' ? 'push_to_talk' : 'voice_activity';
    });
    const [pushToTalkKey, setPushToTalkKeyState] = useState(() => localStorage.getItem(STORED_PUSH_TO_TALK_KEY_KEY) || 'KeyV');
    const [isPushToTalkActive, setIsPushToTalkActive] = useState(false);
    const [micSensitivity, setMicSensitivityState] = useState(() => {
        const stored = localStorage.getItem(STORED_MIC_SENSITIVITY_KEY);
        return stored ? parseInt(stored, 10) : -40;
    });

    const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceInfo[]>([]);
    const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>([]);
    const [videoInputDevices, setVideoInputDevices] = useState<MediaDeviceInfo[]>([]);

    const [selectedAudioInputDeviceId, setSelectedAudioInputDeviceId] = useState<string | null>(null);
    const [selectedAudioOutputDeviceId, setSelectedAudioOutputDeviceId] = useState<string | null>(null);
    const [selectedVideoInputDeviceId, setSelectedVideoInputDeviceId] = useState<string | null>(null);

    const [showRejoinModal, setShowRejoinModal] = useState(false);
    const [savedChannelId, setSavedChannelId] = useState<bigint | null>(null);
    const reducers = useReducers();

    const localStreamRef = useRef<MediaStream | null>(null);
    const screenStreamRef = useRef<MediaStream | null>(null);
    const peersRef = useRef<Map<bigint, PeerEntry>>(new Map());
    const processedSignalsRef = useRef<Set<bigint>>(new Set());
    const reconnectTimersRef = useRef<Map<bigint, number>>(new Map());
    const sensitivityGateCtxRef = useRef<AudioContext | null>(null);
    const sensitivityGateFrameRef = useRef<number>(0);
    const sensitivityGateTimerRef = useRef<number | null>(null);

    const isMutedRef = useRef(isMuted);
    const isDeafenedRef = useRef(isDeafened);
    const isVideoEnabledRef = useRef(isVideoEnabled);
    const isScreenSharingRef = useRef(isScreenSharing);
    const voiceQualityRef = useRef<VoiceQuality>(voiceQuality);
    const inputModeRef = useRef<VoiceInputMode>(inputMode);
    const pushToTalkKeyRef = useRef(pushToTalkKey);
    const isPushToTalkActiveRef = useRef(isPushToTalkActive);
    const currentChannelRef = useRef<bigint | null>(null);
    const micSensitivityRef = useRef(micSensitivity);

    const myUser = useCurrentUser(users);

    const myVoiceState = useMemo(() => {
        if (!myUser) return null;
        return [...voiceStates].find((vs) => vs.userId === myUser.id) ?? null;
    }, [myUser, voiceStates]);

    const currentChannelId = myVoiceState?.channelId ?? null;

    const refreshMediaDevices = useCallback(async () => {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            setAudioInputDevices(devices.filter((d) => d.kind === 'audioinput'));
            setAudioOutputDevices(devices.filter((d) => d.kind === 'audiooutput'));
            setVideoInputDevices(devices.filter((d) => d.kind === 'videoinput'));
        } catch (err) {
            console.warn('[Voice] Failed to enumerate media devices:', err);
        }
    }, []);

    const sendVoiceStateUpdate = useCallback((next: { isMuted?: boolean; isDeafened?: boolean }) => {
        if (!reducers || !currentChannelRef.current) return;

        reducers.updateVoiceState({
            isMuted: next.isMuted,
            isDeafened: next.isDeafened,
        });
    }, [reducers]);

    const shouldTransmitAudio = useCallback(() => {
        if (isMutedRef.current) return false;
        if (inputModeRef.current === 'push_to_talk') {
            return isPushToTalkActiveRef.current;
        }
        return true;
    }, []);

    const applyAudioGateToStream = useCallback((stream: MediaStream | null) => {
        if (!stream) return;
        const enabled = shouldTransmitAudio();
        stream.getAudioTracks().forEach((track) => {
            track.enabled = enabled;
        });
    }, [shouldTransmitAudio]);

    const syncVoiceMuteState = useCallback(() => {
        sendVoiceStateUpdate({ isMuted: !shouldTransmitAudio() });
    }, [sendVoiceStateUpdate, shouldTransmitAudio]);

    const closeLocalStream = useCallback(() => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((track) => track.stop());
            localStreamRef.current = null;
            setLocalStream(null);
        }

        if (screenStreamRef.current) {
            screenStreamRef.current.getTracks().forEach((track) => track.stop());
            screenStreamRef.current = null;
        }

        isScreenSharingRef.current = false;
        setIsScreenSharing(false);
    }, []);

    const replaceLocalStream = useCallback(
        (nextStream: MediaStream | null) => {
            const previous = localStreamRef.current;
            if (previous && previous !== nextStream) {
                previous.getTracks().forEach((track) => track.stop());
            }

            localStreamRef.current = nextStream;
            setLocalStream(nextStream);
        },
        [],
    );

    const destroyPeer = useCallback((peerId: bigint) => {
        const timer = reconnectTimersRef.current.get(peerId);
        if (timer) {
            window.clearTimeout(timer);
            reconnectTimersRef.current.delete(peerId);
        }

        const entry = peersRef.current.get(peerId);
        if (entry) {
            entry.pc.ontrack = null;
            entry.pc.onconnectionstatechange = null;
            entry.pc.close();
            peersRef.current.delete(peerId);
        }

        setRemoteStreams((prev) => {
            if (!prev.has(peerId)) return prev;
            const next = new Map(prev);
            next.delete(peerId);
            return next;
        });
    }, []);

    const teardownPeers = useCallback(() => {
        const peerIds = [...peersRef.current.keys()];
        peerIds.forEach((peerId) => destroyPeer(peerId));
    }, [destroyPeer]);

    const schedulePeerReconnect = useCallback(
        (peerId: bigint, channelId: bigint, isInitiator: boolean, createPeer: (id: bigint, initiator: boolean, cid: bigint) => Promise<PeerEntry | null>) => {
            if (!isInitiator || currentChannelRef.current !== channelId) return;
            if (reconnectTimersRef.current.has(peerId)) return;

            const timer = window.setTimeout(() => {
                reconnectTimersRef.current.delete(peerId);

                if (currentChannelRef.current !== channelId) return;
                if (peersRef.current.has(peerId)) return;

                void createPeer(peerId, true, channelId);
            }, 700);

            reconnectTimersRef.current.set(peerId, timer);
        },
        [],
    );

    const sendSignal = useCallback((peerId: bigint, channelId: bigint, signal: PeerSignal) => {
        if (!reducers) return;

        reducers.sendSignal({
            channelId,
            receiverId: peerId,
            signal: JSON.stringify(signal),
        });
    }, [reducers]);

    const createPeer = useCallback(
        async (peerId: bigint, isInitiator: boolean, channelId: bigint): Promise<PeerEntry | null> => {
            if (currentChannelRef.current !== channelId) return null;
            if (peersRef.current.has(peerId)) return peersRef.current.get(peerId) ?? null;

            const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
            const remoteStream = new MediaStream();

            const entry: PeerEntry = {
                peerId,
                pc,
                remoteStream,
                isInitiator,
                channelId,
            };

            peersRef.current.set(peerId, entry);
            setRemoteStreams((prev) => new Map(prev).set(peerId, remoteStream));

            pc.ontrack = (event) => {
                const incomingTrack = event.track;
                if (remoteStream.getTracks().some((track) => track.id === incomingTrack.id)) return;
                remoteStream.addTrack(incomingTrack);
                setRemoteStreams((prev) => new Map(prev).set(peerId, remoteStream));
            };

            pc.onconnectionstatechange = () => {
                const state = pc.connectionState;
                if (state === 'connected') {
                    const timer = reconnectTimersRef.current.get(peerId);
                    if (timer) {
                        window.clearTimeout(timer);
                        reconnectTimersRef.current.delete(peerId);
                    }
                    return;
                }

                if (state !== 'failed' && state !== 'disconnected' && state !== 'closed') return;

                const shouldReconnect = state !== 'closed' && entry.isInitiator;
                destroyPeer(peerId);
                schedulePeerReconnect(peerId, channelId, shouldReconnect, createPeer);
            };

            const stream = localStreamRef.current;
            if (stream) {
                stream.getTracks().forEach((track) => {
                    pc.addTrack(track, stream);
                });
            } else {
                pc.addTransceiver('audio', { direction: 'recvonly' });
                if (isVideoEnabledRef.current) {
                    pc.addTransceiver('video', { direction: 'recvonly' });
                }
            }

            if (isInitiator) {
                try {
                    const offer = await pc.createOffer({
                        offerToReceiveAudio: true,
                        offerToReceiveVideo: true,
                    });
                    await pc.setLocalDescription(offer);
                    await waitForIceGatheringComplete(pc);

                    const localDescription = pc.localDescription;
                    if (localDescription?.sdp) {
                        sendSignal(peerId, channelId, {
                            type: 'offer',
                            sdp: localDescription.sdp,
                        });
                    }
                } catch (err) {
                    console.error(`[Voice] Failed to create offer for peer ${peerId.toString()}:`, err);
                    destroyPeer(peerId);
                    schedulePeerReconnect(peerId, channelId, true, createPeer);
                    return null;
                }
            }

            return entry;
        },
        [destroyPeer, schedulePeerReconnect, sendSignal],
    );

    const createMediaConstraints = useCallback(
        (options?: {
            audioDeviceId?: string | null;
            videoDeviceId?: string | null;
            includeVideo?: boolean;
        }): MediaStreamConstraints => {
            const audioDeviceId = options?.audioDeviceId ?? selectedAudioInputDeviceId;
            const videoDeviceId = options?.videoDeviceId ?? selectedVideoInputDeviceId;
            const includeVideo = options?.includeVideo ?? isVideoEnabledRef.current;

            const quality = voiceQualityRef.current;

            const audio: MediaTrackConstraints = {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            };

            if (quality === 'high') {
                audio.sampleRate = 48000;
            } else if (quality === 'low') {
                audio.sampleRate = 24000;
            }

            if (audioDeviceId) {
                audio.deviceId = { exact: audioDeviceId };
            }

            if (!includeVideo) {
                return { audio, video: false };
            }

            const videoPresets: Record<VoiceQuality, { width: number; height: number; idealFps: number; maxFps: number }> = {
                low: { width: 640, height: 360, idealFps: 15, maxFps: 24 },
                balanced: { width: 1280, height: 720, idealFps: 24, maxFps: 30 },
                high: { width: 1920, height: 1080, idealFps: 30, maxFps: 60 },
            };
            const preset = videoPresets[quality];

            const video: MediaTrackConstraints = {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
                frameRate: { ideal: preset.idealFps, max: preset.maxFps },
            };

            if (videoDeviceId) {
                video.deviceId = { exact: videoDeviceId };
            }

            return { audio, video };
        },
        [selectedAudioInputDeviceId, selectedVideoInputDeviceId],
    );

    const rebuildMesh = useCallback(async () => {
        if (!currentChannelRef.current || !myUser) return;

        teardownPeers();

        const remoteUserIds = [...voiceStates]
            .filter((vs) => vs.channelId === currentChannelRef.current && vs.userId !== myUser.id)
            .map((vs) => vs.userId);

        remoteUserIds.forEach((otherId) => {
            if (myUser.id < otherId) {
                void createPeer(otherId, true, currentChannelRef.current!);
            }
        });
    }, [createPeer, myUser, teardownPeers, voiceStates]);

    const acquireLocalMedia = useCallback(
        async (options?: {
            audioDeviceId?: string | null;
            videoDeviceId?: string | null;
            includeVideo?: boolean;
        }): Promise<MediaStream> => {
            const constraints = createMediaConstraints(options);
            const stream = await navigator.mediaDevices.getUserMedia(constraints);

            applyAudioGateToStream(stream);
            stream.getVideoTracks().forEach((track) => {
                track.enabled = isVideoEnabledRef.current;
            });

            replaceLocalStream(stream);
            await refreshMediaDevices();
            setMediaError(null);
            syncVoiceMuteState();

            return stream;
        },
        [applyAudioGateToStream, createMediaConstraints, refreshMediaDevices, replaceLocalStream, syncVoiceMuteState],
    );

    const joinChannel = useCallback((channelId: bigint) => {
        if (!reducers) return;

        setMediaError(null);
        reducers.joinVoiceChannel({ channelId });
    }, [reducers]);

    const leaveChannel = useCallback(() => {
        if (reducers) {
            reducers.leaveVoiceChannel({});
            reducers.cleanSignals({});
        }

        localStorage.removeItem(STORED_VOICE_CHANNEL_KEY);
        teardownPeers();
        closeLocalStream();
        setRemoteStreams(new Map());
        processedSignalsRef.current.clear();
        isPushToTalkActiveRef.current = false;
        setIsPushToTalkActive(false);
    }, [closeLocalStream, reducers, teardownPeers]);

    const toggleMute = useCallback(async () => {
        const nextMuted = !isMutedRef.current;
        isMutedRef.current = nextMuted;
        setIsMuted(nextMuted);

        const stream = localStreamRef.current;
        const audioTrack = stream?.getAudioTracks()[0] ?? null;

        if (audioTrack) {
            applyAudioGateToStream(stream);
        } else if (!nextMuted && currentChannelRef.current) {
            try {
                await acquireLocalMedia({ includeVideo: isVideoEnabledRef.current });
                await rebuildMesh();
            } catch (err) {
                const message = getErrorMessage(err);
                console.warn('[Voice] Failed to unmute and reacquire microphone:', message);
                setMediaError(message);
                isMutedRef.current = true;
                setIsMuted(true);
            }
        }

        syncVoiceMuteState();
    }, [acquireLocalMedia, applyAudioGateToStream, rebuildMesh, syncVoiceMuteState]);

    const toggleDeafen = useCallback(() => {
        const nextDeafened = !isDeafenedRef.current;
        isDeafenedRef.current = nextDeafened;
        setIsDeafened(nextDeafened);
        sendVoiceStateUpdate({ isDeafened: nextDeafened });
    }, [sendVoiceStateUpdate]);

    const toggleVideo = useCallback(async () => {
        const nextVideoEnabled = !isVideoEnabledRef.current;
        isVideoEnabledRef.current = nextVideoEnabled;
        setIsVideoEnabled(nextVideoEnabled);

        if (isScreenSharingRef.current) {
            if (screenStreamRef.current) {
                screenStreamRef.current.getTracks().forEach((track) => track.stop());
                screenStreamRef.current = null;
            }
            isScreenSharingRef.current = false;
            setIsScreenSharing(false);
        }

        // Release existing video tracks before requesting new media to prevent
        // "Failed to allocate videosource" errors from the camera being held.
        const currentStream = localStreamRef.current;
        if (currentStream) {
            const videoTracks = currentStream.getVideoTracks();
            videoTracks.forEach((track) => track.stop());
            videoTracks.forEach((track) => currentStream.removeTrack(track));
        }

        try {
            await acquireLocalMedia({ includeVideo: nextVideoEnabled });
            if (currentChannelRef.current) {
                await rebuildMesh();
            }
            setMediaError(null);
        } catch (err) {
            const message = getErrorMessage(err);
            console.warn('[Voice] Failed to toggle camera:', message);
            setMediaError(message);

            isVideoEnabledRef.current = false;
            setIsVideoEnabled(false);
        }
    }, [acquireLocalMedia, rebuildMesh]);

    const toggleScreenShare = useCallback(async () => {
        if (isScreenSharingRef.current) {
            if (screenStreamRef.current) {
                screenStreamRef.current.getTracks().forEach((track) => track.stop());
                screenStreamRef.current = null;
            }
            isScreenSharingRef.current = false;
            setIsScreenSharing(false);

            try {
                await acquireLocalMedia({ includeVideo: isVideoEnabledRef.current });
                if (currentChannelRef.current) {
                    await rebuildMesh();
                }
                setMediaError(null);
            } catch (err) {
                const message = getErrorMessage(err);
                setMediaError(message);
            }
            return;
        }

        try {
            const displayStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    frameRate: { ideal: voiceQualityRef.current === 'high' ? 60 : 30, max: voiceQualityRef.current === 'low' ? 24 : 60 },
                },
                audio: false,
            });

            const displayTrack = displayStream.getVideoTracks()[0];
            if (!displayTrack) {
                throw new Error('No display video track available');
            }

            const audioStream = await navigator.mediaDevices.getUserMedia(
                createMediaConstraints({ includeVideo: false }),
            );
            const mergedStream = new MediaStream([
                ...audioStream.getAudioTracks(),
                displayTrack,
            ]);

            displayTrack.onended = () => {
                if (isScreenSharingRef.current) {
                    void toggleScreenShare();
                }
            };

            isVideoEnabledRef.current = true;
            setIsVideoEnabled(true);
            isScreenSharingRef.current = true;
            setIsScreenSharing(true);
            screenStreamRef.current = displayStream;

            applyAudioGateToStream(mergedStream);
            replaceLocalStream(mergedStream);
            syncVoiceMuteState();

            if (currentChannelRef.current) {
                await rebuildMesh();
            }

            setMediaError(null);
        } catch (err) {
            const message = getErrorMessage(err);
            console.warn('[Voice] Failed to toggle screen share:', message);
            setMediaError(message);
        }
    }, [acquireLocalMedia, applyAudioGateToStream, createMediaConstraints, rebuildMesh, replaceLocalStream, syncVoiceMuteState]);

    const setVoiceQuality = useCallback(async (quality: VoiceQuality) => {
        voiceQualityRef.current = quality;
        setVoiceQualityState(quality);
        localStorage.setItem(STORED_VOICE_QUALITY_KEY, quality);

        if (!currentChannelRef.current && !localStreamRef.current) return;

        try {
            await acquireLocalMedia({ includeVideo: isVideoEnabledRef.current && !isScreenSharingRef.current });
            if (currentChannelRef.current) {
                await rebuildMesh();
            }
            setMediaError(null);
        } catch (err) {
            const message = getErrorMessage(err);
            console.warn('[Voice] Failed to apply voice quality:', message);
            setMediaError(message);
        }
    }, [acquireLocalMedia, rebuildMesh]);

    const setInputMode = useCallback((mode: VoiceInputMode) => {
        inputModeRef.current = mode;
        setInputModeState(mode);
        localStorage.setItem(STORED_VOICE_INPUT_MODE_KEY, mode);

        if (mode !== 'push_to_talk') {
            isPushToTalkActiveRef.current = false;
            setIsPushToTalkActive(false);
        }

        applyAudioGateToStream(localStreamRef.current);
        syncVoiceMuteState();
    }, [applyAudioGateToStream, syncVoiceMuteState]);

    const setPushToTalkKey = useCallback((code: string) => {
        if (!code) return;
        pushToTalkKeyRef.current = code;
        setPushToTalkKeyState(code);
        localStorage.setItem(STORED_PUSH_TO_TALK_KEY_KEY, code);
    }, []);

    const setMicSensitivity = useCallback((value: number) => {
        micSensitivityRef.current = value;
        setMicSensitivityState(value);
        localStorage.setItem(STORED_MIC_SENSITIVITY_KEY, String(value));
    }, []);

    const setAudioInputDevice = useCallback(
        async (deviceId: string) => {
            setSelectedAudioInputDeviceId(deviceId);

            if (!currentChannelRef.current && !localStreamRef.current) {
                return;
            }

            try {
                await acquireLocalMedia({
                    audioDeviceId: deviceId,
                    includeVideo: isVideoEnabledRef.current && !isScreenSharingRef.current,
                });
                if (currentChannelRef.current) {
                    await rebuildMesh();
                }
                setMediaError(null);
            } catch (err) {
                const message = getErrorMessage(err);
                console.warn('[Voice] Failed to switch microphone:', message);
                setMediaError(message);
            }
        },
        [acquireLocalMedia, rebuildMesh],
    );

    const setAudioOutputDevice = useCallback(async (deviceId: string) => {
        setSelectedAudioOutputDeviceId(deviceId);
    }, []);

    const setVideoInputDevice = useCallback(
        async (deviceId: string) => {
            setSelectedVideoInputDeviceId(deviceId);

            if (!isVideoEnabledRef.current || isScreenSharingRef.current) {
                return;
            }

            try {
                await acquireLocalMedia({
                    videoDeviceId: deviceId,
                    includeVideo: true,
                });
                if (currentChannelRef.current) {
                    await rebuildMesh();
                }
                setMediaError(null);
            } catch (err) {
                const message = getErrorMessage(err);
                console.warn('[Voice] Failed to switch camera:', message);
                setMediaError(message);
            }
        },
        [acquireLocalMedia, rebuildMesh],
    );

    useEffect(() => {
        isMutedRef.current = isMuted;
    }, [isMuted]);

    useEffect(() => {
        isDeafenedRef.current = isDeafened;
    }, [isDeafened]);

    useEffect(() => {
        isVideoEnabledRef.current = isVideoEnabled;
    }, [isVideoEnabled]);

    useEffect(() => {
        isScreenSharingRef.current = isScreenSharing;
    }, [isScreenSharing]);

    useEffect(() => {
        voiceQualityRef.current = voiceQuality;
    }, [voiceQuality]);

    useEffect(() => {
        inputModeRef.current = inputMode;
    }, [inputMode]);

    useEffect(() => {
        pushToTalkKeyRef.current = pushToTalkKey;
    }, [pushToTalkKey]);

    useEffect(() => {
        isPushToTalkActiveRef.current = isPushToTalkActive;
    }, [isPushToTalkActive]);

    useEffect(() => {
        micSensitivityRef.current = micSensitivity;
    }, [micSensitivity]);

    useEffect(() => {
        currentChannelRef.current = currentChannelId;
    }, [currentChannelId]);

    // ── Mic sensitivity noise gate ──────────────────────────────────────────
    // Monitors the local audio level via Web Audio AnalyserNode and
    // enables/disables the audio track when the level crosses the threshold.
    // Only active in voice_activity mode when not muted.
    useEffect(() => {
        const stream = localStream;
        if (!stream || !currentChannelId) return;
        if (inputMode !== 'voice_activity') return;
        if (isMuted) return;

        const audioTrack = stream.getAudioTracks()[0];
        if (!audioTrack) return;

        let cancelled = false;
        let gateHoldTimer: number | null = null;

        const setup = () => {
            try {
                const ctx = new AudioContext();
                sensitivityGateCtxRef.current = ctx;
                const source = ctx.createMediaStreamSource(stream);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                analyser.smoothingTimeConstant = 0.4;
                source.connect(analyser);

                const dataArray = new Uint8Array(analyser.frequencyBinCount);

                const tick = () => {
                    if (cancelled) return;
                    analyser.getByteFrequencyData(dataArray);
                    let sum = 0;
                    for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
                    const avg = sum / dataArray.length;
                    // Convert to dB: normalize 0-255 to 0-1, then 20*log10
                    const amplitude = avg / 255;
                    const levelDb = amplitude > 0 ? Math.max(-100, 20 * Math.log10(amplitude)) : -100;
                    const threshold = micSensitivityRef.current;

                    // Skip gating when muted, PTT, or threshold at -100 (always open)
                    if (isMutedRef.current || inputModeRef.current !== 'voice_activity' || threshold <= -100) {
                        sensitivityGateFrameRef.current = requestAnimationFrame(tick);
                        return;
                    }

                    if (levelDb > threshold) {
                        // Audio above threshold – open the gate
                        if (gateHoldTimer !== null) {
                            window.clearTimeout(gateHoldTimer);
                            gateHoldTimer = null;
                        }
                        if (!audioTrack.enabled) {
                            audioTrack.enabled = true;
                        }
                    } else {
                        // Audio below threshold – close after hold period
                        if (audioTrack.enabled && gateHoldTimer === null) {
                            gateHoldTimer = window.setTimeout(() => {
                                if (!cancelled && !isMutedRef.current && inputModeRef.current === 'voice_activity') {
                                    audioTrack.enabled = false;
                                }
                                gateHoldTimer = null;
                            }, 200);
                        }
                    }

                    sensitivityGateFrameRef.current = requestAnimationFrame(tick);
                };

                sensitivityGateFrameRef.current = requestAnimationFrame(tick);
            } catch {
                // Ignore – AudioContext may not be available
            }
        };

        setup();

        return () => {
            cancelled = true;
            if (sensitivityGateFrameRef.current) cancelAnimationFrame(sensitivityGateFrameRef.current);
            if (gateHoldTimer !== null) window.clearTimeout(gateHoldTimer);
            sensitivityGateTimerRef.current = null;
            if (sensitivityGateCtxRef.current) {
                void sensitivityGateCtxRef.current.close();
                sensitivityGateCtxRef.current = null;
            }
            // Re-enable track on cleanup so other logic (mute/PTT) isn't left in a bad state
            if (audioTrack && !isMutedRef.current) {
                audioTrack.enabled = true;
            }
        };
    }, [localStream, currentChannelId, inputMode, isMuted]);

    useEffect(() => {
        void refreshMediaDevices();

        const handleDeviceChange = () => {
            void refreshMediaDevices();
        };

        navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);

        return () => {
            navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
        };
    }, [refreshMediaDevices]);

    useEffect(() => {
        if (!myVoiceState) return;

        isMutedRef.current = myVoiceState.isMuted;
        setIsMuted(myVoiceState.isMuted);

        isDeafenedRef.current = myVoiceState.isDeafened;
        setIsDeafened(myVoiceState.isDeafened);

        const stream = localStreamRef.current;
        if (stream) {
            applyAudioGateToStream(stream);
        }
    }, [applyAudioGateToStream, myVoiceState]);

    useEffect(() => {
        if (currentChannelId !== null) {
            localStorage.setItem(STORED_VOICE_CHANNEL_KEY, currentChannelId.toString());
        }
    }, [currentChannelId]);

    useEffect(() => {
        const savedId = localStorage.getItem(STORED_VOICE_CHANNEL_KEY);
        if (!savedId) return;

        try {
            setSavedChannelId(BigInt(savedId));
            setShowRejoinModal(true);
        } catch {
            localStorage.removeItem(STORED_VOICE_CHANNEL_KEY);
        }
    }, []);

    useEffect(() => {
        if (currentChannelId === null) return;
        setShowRejoinModal(false);
    }, [currentChannelId]);

    useEffect(() => {
        if (!currentChannelId || !myUser) {
            teardownPeers();
            setRemoteStreams(new Map());
            processedSignalsRef.current.clear();

            if (!currentChannelId) {
                closeLocalStream();
            }
            return;
        }

        if (!localStreamRef.current) {
            void acquireLocalMedia({ includeVideo: isVideoEnabledRef.current }).catch((err) => {
                const message = getErrorMessage(err);
                console.warn('[Voice] Could not capture microphone, continuing in listen-only mode:', message);
                setMediaError(message);

                isMutedRef.current = true;
                setIsMuted(true);
                syncVoiceMuteState();
            });
        }
    }, [acquireLocalMedia, closeLocalStream, currentChannelId, myUser, syncVoiceMuteState, teardownPeers]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (inputModeRef.current !== 'push_to_talk') return;
            if (event.code !== pushToTalkKeyRef.current) return;
            if (event.repeat) return;

            const target = event.target as HTMLElement | null;
            if (target) {
                const tag = target.tagName.toLowerCase();
                const isInputLike =
                    tag === 'input' ||
                    tag === 'textarea' ||
                    tag === 'select' ||
                    target.isContentEditable;
                if (isInputLike) return;
            }

            isPushToTalkActiveRef.current = true;
            setIsPushToTalkActive(true);
            applyAudioGateToStream(localStreamRef.current);
            syncVoiceMuteState();
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (inputModeRef.current !== 'push_to_talk') return;
            if (event.code !== pushToTalkKeyRef.current) return;

            isPushToTalkActiveRef.current = false;
            setIsPushToTalkActive(false);
            applyAudioGateToStream(localStreamRef.current);
            syncVoiceMuteState();
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
        };
    }, [applyAudioGateToStream, syncVoiceMuteState]);

    useEffect(() => {
        if (!currentChannelId || !myUser) return;

        const remoteUserIds = [...voiceStates]
            .filter((vs) => vs.channelId === currentChannelId && vs.userId !== myUser.id)
            .map((vs) => vs.userId);

        peersRef.current.forEach((entry, peerId) => {
            const stillPresent = remoteUserIds.some((id) => id === peerId);
            if (!stillPresent || entry.channelId !== currentChannelId) {
                destroyPeer(peerId);
            }
        });

        remoteUserIds.forEach((otherId) => {
            if (peersRef.current.has(otherId)) return;
            if (myUser.id < otherId) {
                void createPeer(otherId, true, currentChannelId);
            }
        });
    }, [createPeer, currentChannelId, destroyPeer, myUser, voiceStates]);

    useEffect(() => {
        if (!currentChannelId || !myUser) return;

        const mySignals = [...signalMessages]
            .filter((signal) => signal.receiverId === myUser.id && signal.channelId === currentChannelId)
            .sort((a, b) => Number(a.createdAt.microsSinceUnixEpoch - b.createdAt.microsSinceUnixEpoch));

        if (mySignals.length === 0) return;

        let cancelled = false;

        const processSignals = async () => {
            let processedCount = 0;

            for (const signalMessage of mySignals) {
                if (cancelled) return;
                if (processedSignalsRef.current.has(signalMessage.id)) continue;

                processedSignalsRef.current.add(signalMessage.id);

                let parsed: unknown;
                try {
                    parsed = JSON.parse(signalMessage.signal);
                } catch {
                    console.warn('[Voice] Ignoring malformed signal payload:', signalMessage.id.toString());
                    continue;
                }

                if (!isPeerSignal(parsed)) {
                    console.warn('[Voice] Ignoring unsupported signal shape:', signalMessage.id.toString());
                    continue;
                }

                const payload = parsed;
                const senderId = signalMessage.senderId;
                const senderInChannel = [...voiceStates].some(
                    (vs) => vs.channelId === currentChannelId && vs.userId === senderId,
                );

                if (!senderInChannel) {
                    continue;
                }

                let entry: PeerEntry | undefined | null = peersRef.current.get(senderId);

                if (!entry && payload.type === 'offer') {
                    entry = await createPeer(senderId, false, currentChannelId);
                }

                if (!entry) {
                    continue;
                }

                try {
                    if (payload.type === 'offer') {
                        // Handle offer collision: if we already sent an offer (have-local-offer),
                        // roll back first so we can accept the remote offer cleanly.
                        if (entry.pc.signalingState === 'have-local-offer') {
                            await entry.pc.setLocalDescription({ type: 'rollback' });
                        }
                        if (entry.pc.signalingState !== 'stable') {
                            console.warn(`[Voice] Skipping offer from ${senderId.toString()} – state is ${entry.pc.signalingState}`);
                            continue;
                        }
                        await entry.pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
                        const answer = await entry.pc.createAnswer();
                        await entry.pc.setLocalDescription(answer);
                        await waitForIceGatheringComplete(entry.pc);

                        const localDescription = entry.pc.localDescription;
                        if (localDescription?.sdp) {
                            sendSignal(senderId, currentChannelId, {
                                type: 'answer',
                                sdp: localDescription.sdp,
                            });
                        }
                    } else if (payload.type === 'answer' && entry.isInitiator) {
                        // Only apply the answer if we're actually expecting one
                        if (entry.pc.signalingState !== 'have-local-offer') {
                            console.warn(`[Voice] Ignoring stale answer from ${senderId.toString()} – state is ${entry.pc.signalingState}`);
                            continue;
                        }
                        await entry.pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
                    }

                    processedCount += 1;
                } catch (err) {
                    console.error(
                        `[Voice] Failed to process ${payload.type} from ${senderId.toString()}:`,
                        err,
                    );
                    destroyPeer(senderId);
                }
            }

            if (processedCount > 0) {
                if (reducers) {
                    reducers.cleanSignals({});
                }
            }
        };

        void processSignals();

        return () => {
            cancelled = true;
        };
    }, [createPeer, currentChannelId, destroyPeer, myUser, sendSignal, signalMessages, voiceStates]);

    useEffect(() => {
        return () => {
            teardownPeers();
            closeLocalStream();
            reconnectTimersRef.current.forEach((timer) => window.clearTimeout(timer));
            reconnectTimersRef.current.clear();
        };
    }, [closeLocalStream, teardownPeers]);

    const confirmRejoin = useCallback(() => {
        if (savedChannelId !== null) {
            joinChannel(savedChannelId);
        }
        setShowRejoinModal(false);
    }, [joinChannel, savedChannelId]);

    const cancelRejoin = useCallback(() => {
        localStorage.removeItem(STORED_VOICE_CHANNEL_KEY);
        setSavedChannelId(null);
        setShowRejoinModal(false);
    }, []);

    const peersList = useMemo(
        () => [...remoteStreams.entries()].map(([peerId, stream]) => ({ peerId, stream })),
        [remoteStreams],
    );

    return (
        <VoiceContext.Provider
            value={{
                localStream,
                peers: peersList,
                currentChannelId,
                isMuted,
                isDeafened,
                isVideoEnabled,
                isScreenSharing,
                mediaError,
                voiceQuality,
                inputMode,
                pushToTalkKey,
                isPushToTalkActive,
                micSensitivity,
                audioInputDevices,
                audioOutputDevices,
                videoInputDevices,
                selectedAudioInputDeviceId,
                selectedAudioOutputDeviceId,
                selectedVideoInputDeviceId,
                joinChannel,
                leaveChannel,
                toggleMute,
                toggleDeafen,
                toggleVideo,
                toggleScreenShare,
                setAudioInputDevice,
                setAudioOutputDevice,
                setVideoInputDevice,
                setVoiceQuality,
                setInputMode,
                setPushToTalkKey,
                setMicSensitivity,
            }}
        >
            {children}

            {peersList.map((peer) => (
                <GlobalAudioPlayer
                    key={peer.peerId.toString()}
                    stream={peer.stream}
                    peerId={peer.peerId}
                    outputDeviceId={selectedAudioOutputDeviceId}
                    isDeafened={isDeafened}
                />
            ))}

            {showRejoinModal && (
                <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50">
                    <div className="bg-oled-surface border border-oled-border rounded-lg p-6 max-w-sm w-full shadow-2xl">
                        <h3 className="text-lg font-semibold mb-2">Rejoin Voice Channel?</h3>
                        <p className="text-text-secondary text-sm mb-6">
                            You were in a voice channel before disconnecting. Would you like to rejoin?
                        </p>
                        <div className="flex justify-end gap-3">
                            <button
                                onClick={cancelRejoin}
                                className="px-4 py-2 text-sm hover:underline text-text-secondary hover:text-text-primary"
                            >
                                No thanks
                            </button>
                            <button
                                onClick={confirmRejoin}
                                className="px-4 py-2 bg-success text-black rounded font-medium hover:bg-success-hover transition-colors text-sm"
                            >
                                Rejoin Voice
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </VoiceContext.Provider>
    );
}

export function useVoice() {
    const context = useContext(VoiceContext);
    if (!context) throw new Error('useVoice must be used within VoiceProvider');
    return context;
}
