import { useEffect, useRef, useState } from 'react';
import { useVoice } from '../contexts/VoiceContext';

export function VoiceControlBar() {
    const {
        toggleMute,
        toggleDeafen,
        toggleVideo,
        toggleScreenShare,
        leaveChannel,
        isMuted,
        isDeafened,
        isVideoEnabled,
        isScreenSharing,
        mediaError,
        voiceQuality,
        inputMode,
        pushToTalkKey,
        isPushToTalkActive,
        audioInputDevices,
        audioOutputDevices,
        videoInputDevices,
        selectedAudioInputDeviceId,
        selectedAudioOutputDeviceId,
        selectedVideoInputDeviceId,
        setAudioInputDevice,
        setAudioOutputDevice,
        setVideoInputDevice,
        setVoiceQuality,
        setInputMode,
        setPushToTalkKey,
    } = useVoice();

    const [showAudioDropdown, setShowAudioDropdown] = useState(false);
    const [showOutputDropdown, setShowOutputDropdown] = useState(false);
    const [showVideoDropdown, setShowVideoDropdown] = useState(false);
    const [showSettingsDropdown, setShowSettingsDropdown] = useState(false);

    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutsideClick = (event: MouseEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                setShowAudioDropdown(false);
                setShowOutputDropdown(false);
                setShowVideoDropdown(false);
                setShowSettingsDropdown(false);
            }
        };

        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, []);

    const closeOtherMenus = () => {
        setShowAudioDropdown(false);
        setShowOutputDropdown(false);
        setShowVideoDropdown(false);
        setShowSettingsDropdown(false);
    };

    const toggleAudioDropdown = () => {
        const next = !showAudioDropdown;
        closeOtherMenus();
        setShowAudioDropdown(next);
    };

    const toggleOutputDropdown = () => {
        const next = !showOutputDropdown;
        closeOtherMenus();
        setShowOutputDropdown(next);
    };

    const toggleVideoDropdown = () => {
        const next = !showVideoDropdown;
        closeOtherMenus();
        setShowVideoDropdown(next);
    };

    const toggleSettingsDropdown = () => {
        const next = !showSettingsDropdown;
        closeOtherMenus();
        setShowSettingsDropdown(next);
    };

    const pushToTalkKeyLabel = pushToTalkKey.replace(/^Key/, '').replace(/^Digit/, '');

    return (
        <div ref={rootRef} className="max-w-2xl mx-auto space-y-2 w-full">
            <div className="bg-oled-surface border border-oled-border rounded-lg p-2 flex flex-wrap items-center justify-between gap-3 relative z-50">
                <div className="flex items-center gap-2 bg-oled-bg border border-oled-border rounded-md p-1">
                    <button
                        onClick={() => {
                            void toggleMute();
                        }}
                        className={`p-3 rounded-lg hover:bg-oled-bg transition-colors ${isMuted ? 'text-danger' : 'text-text-primary'}`}
                        title={isMuted ? 'Unmute' : 'Mute'}
                    >
                        {isMuted ? (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                            </svg>
                        )}
                    </button>

                    <div className="relative">
                        <button
                            onClick={toggleAudioDropdown}
                            className="p-1.5 hover:bg-oled-bg rounded text-text-secondary"
                            title="Select microphone"
                        >
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </button>
                        {showAudioDropdown && (
                            <div className="absolute bottom-full mb-2 left-0 w-72 bg-oled-surface border border-oled-border rounded-lg shadow-xl p-2 z-50">
                                <h4 className="text-xs font-semibold text-text-secondary mb-2 px-2 uppercase tracking-wide">Microphone</h4>
                                <div className="space-y-1 max-h-48 overflow-y-auto">
                                    {audioInputDevices.length === 0 && (
                                        <p className="text-xs text-text-secondary px-2 py-1">No microphone devices found.</p>
                                    )}
                                    {audioInputDevices.map((device) => {
                                        const isSelected = selectedAudioInputDeviceId
                                            ? selectedAudioInputDeviceId === device.deviceId
                                            : false;

                                        return (
                                            <button
                                                key={device.deviceId}
                                                onClick={() => {
                                                    void setAudioInputDevice(device.deviceId);
                                                    setShowAudioDropdown(false);
                                                }}
                                                className={`w-full text-left px-2 py-1.5 text-sm rounded truncate ${isSelected
                                                    ? 'border border-accent text-accent bg-oled-bg'
                                                    : 'hover:bg-oled-bg text-text-primary'
                                                    }`}
                                            >
                                                {device.label || `Microphone ${device.deviceId.slice(0, 8)}`}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="relative">
                        <button
                            onClick={toggleOutputDropdown}
                            className="p-1.5 hover:bg-oled-bg rounded text-text-secondary"
                            title="Select output"
                        >
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h4l3-3v10l-3-3H3v-4zm14 0a3 3 0 010 4m2-7a7 7 0 010 10" />
                            </svg>
                        </button>
                        {showOutputDropdown && (
                            <div className="absolute bottom-full mb-2 left-0 w-72 bg-oled-surface border border-oled-border rounded-lg shadow-xl p-2 z-50">
                                <h4 className="text-xs font-semibold text-text-secondary mb-2 px-2 uppercase tracking-wide">Output</h4>
                                <div className="space-y-1 max-h-48 overflow-y-auto">
                                    {audioOutputDevices.length === 0 && (
                                        <p className="text-xs text-text-secondary px-2 py-1">No output devices found.</p>
                                    )}
                                    {audioOutputDevices.map((device) => {
                                        const isSelected = selectedAudioOutputDeviceId
                                            ? selectedAudioOutputDeviceId === device.deviceId
                                            : false;

                                        return (
                                            <button
                                                key={device.deviceId}
                                                onClick={() => {
                                                    void setAudioOutputDevice(device.deviceId);
                                                    setShowOutputDropdown(false);
                                                }}
                                                className={`w-full text-left px-2 py-1.5 text-sm rounded truncate ${isSelected
                                                    ? 'border border-accent text-accent bg-oled-bg'
                                                    : 'hover:bg-oled-bg text-text-primary'
                                                    }`}
                                            >
                                                {device.label || `Output ${device.deviceId.slice(0, 8)}`}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2 bg-oled-bg border border-oled-border rounded-md p-1">
                    <button
                        onClick={toggleDeafen}
                        className={`p-3 rounded-lg hover:bg-oled-bg transition-colors ${isDeafened ? 'text-danger' : 'text-text-primary'}`}
                        title={isDeafened ? 'Undeafen' : 'Deafen'}
                    >
                        {isDeafened ? (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 9v6h4l5 4V5L9 9H5z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 9v6h4l5 4V5L9 9H5z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 9a5 5 0 010 6m2-8a9 9 0 010 10" />
                            </svg>
                        )}
                    </button>

                    <button
                        onClick={() => {
                            void toggleVideo();
                        }}
                        className={`p-3 rounded-lg hover:bg-oled-bg transition-colors ${!isVideoEnabled ? 'text-danger' : 'text-text-primary'}`}
                        title={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
                    >
                        {isVideoEnabled ? (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                            </svg>
                        )}
                    </button>

                    <button
                        onClick={() => {
                            void toggleScreenShare();
                        }}
                        className={`p-3 rounded-lg hover:bg-oled-bg transition-colors ${isScreenSharing ? 'text-accent' : 'text-text-primary'}`}
                        title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L7 20h10l-2.75-3M3 4h18v12H3V4z" />
                        </svg>
                    </button>

                    <div className="relative">
                        <button
                            onClick={toggleVideoDropdown}
                            className="p-1.5 hover:bg-oled-bg rounded text-text-secondary"
                            title="Select camera"
                        >
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                        </button>
                        {showVideoDropdown && (
                            <div className="absolute bottom-full mb-2 left-0 w-72 bg-oled-surface border border-oled-border rounded-lg shadow-xl p-2 z-50">
                                <h4 className="text-xs font-semibold text-text-secondary mb-2 px-2 uppercase tracking-wide">Camera</h4>
                                <div className="space-y-1 max-h-48 overflow-y-auto">
                                    {videoInputDevices.length === 0 && (
                                        <p className="text-xs text-text-secondary px-2 py-1">No camera devices found.</p>
                                    )}
                                    {videoInputDevices.map((device) => {
                                        const isSelected = selectedVideoInputDeviceId
                                            ? selectedVideoInputDeviceId === device.deviceId
                                            : false;

                                        return (
                                            <button
                                                key={device.deviceId}
                                                onClick={() => {
                                                    void setVideoInputDevice(device.deviceId);
                                                    setShowVideoDropdown(false);
                                                }}
                                                className={`w-full text-left px-2 py-1.5 text-sm rounded truncate ${isSelected
                                                    ? 'border border-accent text-accent bg-oled-bg'
                                                    : 'hover:bg-oled-bg text-text-primary'
                                                    }`}
                                            >
                                                {device.label || `Camera ${device.deviceId.slice(0, 8)}`}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="relative">
                        <button
                            onClick={toggleSettingsDropdown}
                            className="p-1.5 hover:bg-oled-bg rounded text-text-secondary"
                            title="Voice settings"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                        </button>
                        {showSettingsDropdown && (
                            <div className="absolute bottom-full mb-2 right-0 w-72 bg-oled-surface border border-oled-border rounded-lg shadow-xl p-3 z-50 space-y-3">
                                <div>
                                    <h4 className="text-xs font-semibold text-text-secondary mb-2 uppercase tracking-wide">Voice Quality</h4>
                                    <div className="grid grid-cols-3 gap-1">
                                        {(['low', 'balanced', 'high'] as const).map((quality) => (
                                            <button
                                                key={quality}
                                                onClick={() => {
                                                    void setVoiceQuality(quality);
                                                }}
                                                className={`px-2 py-1.5 text-xs rounded transition-colors ${voiceQuality === quality ? 'border border-accent text-accent bg-oled-bg' : 'hover:bg-oled-bg text-text-primary'}`}
                                            >
                                                {quality}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <h4 className="text-xs font-semibold text-text-secondary mb-2 uppercase tracking-wide">Input Mode</h4>
                                    <div className="grid grid-cols-2 gap-1">
                                        <button
                                            onClick={() => setInputMode('voice_activity')}
                                            className={`px-2 py-1.5 text-xs rounded transition-colors ${inputMode === 'voice_activity' ? 'border border-accent text-accent bg-oled-bg' : 'hover:bg-oled-bg text-text-primary'}`}
                                        >
                                            Voice
                                        </button>
                                        <button
                                            onClick={() => setInputMode('push_to_talk')}
                                            className={`px-2 py-1.5 text-xs rounded transition-colors ${inputMode === 'push_to_talk' ? 'border border-accent text-accent bg-oled-bg' : 'hover:bg-oled-bg text-text-primary'}`}
                                        >
                                            Push-to-talk
                                        </button>
                                    </div>
                                </div>

                                {inputMode === 'push_to_talk' && (
                                    <div className="space-y-2">
                                        <h4 className="text-xs font-semibold text-text-secondary uppercase tracking-wide">Push-to-talk Key</h4>
                                        <button
                                            onClick={() => {
                                                const listener = (event: KeyboardEvent) => {
                                                    event.preventDefault();
                                                    setPushToTalkKey(event.code);
                                                    window.removeEventListener('keydown', listener, true);
                                                };
                                                window.addEventListener('keydown', listener, true);
                                            }}
                                            className="w-full px-2 py-1.5 text-xs rounded border border-oled-border hover:border-accent text-left"
                                        >
                                            Current: {pushToTalkKeyLabel}
                                        </button>
                                        <div className={`text-[11px] ${isPushToTalkActive ? 'text-success' : 'text-text-secondary'}`}>
                                            {isPushToTalkActive ? 'Transmitting while key is held' : 'Hold key to transmit'}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <button
                    onClick={leaveChannel}
                    className="p-3 bg-red-600 hover:bg-red-700 text-white rounded-md transition-colors flex items-center justify-center font-bold"
                    title="Disconnect"
                >
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
                    </svg>
                </button>
            </div>

            {inputMode === 'push_to_talk' && (
                <div className={`text-xs border rounded px-3 py-2 ${isPushToTalkActive ? 'text-success bg-success/10 border-success/20' : 'text-text-secondary bg-oled-surface border-oled-border'}`}>
                    Push-to-talk: hold {pushToTalkKeyLabel}
                </div>
            )}

            {mediaError && (
                <div className="text-xs text-warning bg-warning/10 border border-warning/20 rounded px-3 py-2">
                    {mediaError}
                </div>
            )}
        </div>
    );
}

