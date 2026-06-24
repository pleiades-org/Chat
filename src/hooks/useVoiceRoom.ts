import { useEffect, useRef, useState } from 'react';
import SimplePeer from 'simple-peer';
import { useTable } from 'spacetimedb/react';
import { tables } from '../module_bindings';
import { useUsersMap } from './useLookupMaps';
import { useCurrentUser } from './useCurrentUser';
import { useReducers } from './useDb';

export function useVoiceRoom(channelId: bigint) {
    const [voiceStates] = useTable(tables.voiceState);
    const [signalMessages] = useTable(tables.signalMessage);
    const [users] = useTable(tables.user);
    const usersById = useUsersMap(users);
    const reducers = useReducers();

    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const [remoteStreams, setRemoteStreams] = useState<Map<bigint, MediaStream>>(new Map());
    const peersRef = useRef<Map<bigint, SimplePeer.Instance>>(new Map());
    const processedSignals = useRef<Set<bigint>>(new Set());
    const streamRef = useRef<MediaStream | null>(null);

    const myUser = useCurrentUser(users);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(track => track.stop());
            }
            peersRef.current.forEach(peer => peer.destroy());
            peersRef.current.clear();
        };
    }, []);

    // Initialize Local Stream
    useEffect(() => {
        if (!myUser) return;

        // Check if I am in this channel
        const amInChannel = [...voiceStates].some(vs => vs.channelId === channelId && vs.userId === myUser.id);
        if (!amInChannel) {
            // If I left the channel, cleanup
            if (streamRef.current) {
                streamRef.current.getTracks().forEach(track => track.stop());
                streamRef.current = null;
                setLocalStream(null);
            }
            peersRef.current.forEach(peer => peer.destroy());
            peersRef.current.clear();
            setRemoteStreams(new Map());
            return;
        }

        if (streamRef.current) return; // Already have stream

        navigator.mediaDevices.getUserMedia({ audio: true, video: false })
            .then(stream => {
                streamRef.current = stream;
                setLocalStream(stream);

                // Initiate connections to existing peers with ID > myID (so lower ID initiates)
                // Actually, let's stick to "Lower ID Initiates" rule.
                // If myId < theirId, I initiate.
                // Find all users in channel
                const usersInChannel = [...voiceStates]
                    .filter(vs => vs.channelId === channelId && vs.userId !== myUser.id)
                    .map(vs => vs.userId);

                usersInChannel.forEach(otherId => {
                    if (myUser.id < otherId) {
                        createPeer(otherId, true, stream);
                    }
                });
            })
            .catch(err => {
                console.error('Error accessing microphone:', err);
                alert('Could not access microphone. Please allow microphone access.');
            });
    }, [channelId, voiceStates, myUser]);

    // Handle New Users (VoiceState changes)
    useEffect(() => {
        if (!myUser || !streamRef.current) return;

        const usersInChannel = [...voiceStates]
            .filter(vs => vs.channelId === channelId && vs.userId !== myUser.id)
            .map(vs => vs.userId);

        // Remove peers that left
        peersRef.current.forEach((_, peerId) => {
            if (!usersInChannel.includes(peerId)) {
                destroyPeer(peerId);
            }
        });

        // Add new peers (only if I am initiator)
        usersInChannel.forEach(otherId => {
            if (!peersRef.current.has(otherId) && myUser.id < otherId) {
                createPeer(otherId, true, streamRef.current!);
            }
            // If myId > otherId, we wait for their signal.
        });
    }, [voiceStates, channelId, myUser]);

    // Handle Signals
    useEffect(() => {
        if (!myUser) return;

        // Filter signals for me in this channel
        const mySignals = [...signalMessages]
            .filter(s => s.receiverId === myUser.id && s.channelId === channelId)
            .sort((a, b) => Number(a.createdAt.microsSinceUnixEpoch - b.createdAt.microsSinceUnixEpoch));

        let processedCount = 0;

        mySignals.forEach(msg => {
            if (processedSignals.current.has(msg.id)) return;
            processedSignals.current.add(msg.id);
            processedCount++;

            const senderId = msg.senderId;
            const signalData = JSON.parse(msg.signal);

            if (peersRef.current.has(senderId)) {
                // Existing peer, pass signal
                const peer = peersRef.current.get(senderId);
                peer?.signal(signalData);
            } else {
                // New peer signal? Only if we are not initiator (so they must be lower ID)
                // Or if we somehow missed creating it.
                // If they sent an offer, we should answer.
                if (msg.senderId < myUser.id && signalData.type === 'offer') {
                    // Create peer as non-initiator
                    if (streamRef.current) {
                        createPeer(senderId, false, streamRef.current);
                        peersRef.current.get(senderId)?.signal(signalData);
                    }
                } else {
                    // If we are supposed to initiate (myId < theirId), we shouldn't be receiving an OFFER.
                    // But maybe it's an answer to our offer we haven't sent yet? Unlikely.
                    // Or maybe it's a renegotiation or candidate.
                    // Ideally we should have created peer by now.
                    // If peer doesn't exist and we get a non-offer signal, we can't do much.
                    // But strict "Lower ID Initiates" should prevent logic errors.
                    console.warn('Received signal from unknown peer or unexpected signal type:', senderId, signalData.type);
                }
            }
        });

        // Cleanup signals from DB if we processed some
        if (processedCount > 0) {
            if (reducers) {
                reducers.cleanSignals({});
            }
        }

    }, [signalMessages, channelId, myUser, reducers]);

    const createPeer = (peerId: bigint, initiator: boolean, stream: MediaStream) => {
        if (peersRef.current.has(peerId)) return;

        const peer = new SimplePeer({
            initiator,
            stream,
            trickle: true,
            config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
        });

        peer.on('signal', (data) => {
            if (reducers) {
                reducers.sendSignal({
                    channelId,
                    receiverId: peerId,
                    signal: JSON.stringify(data),
                });
            }
        });

        peer.on('stream', (remoteStream) => {
            setRemoteStreams(prev => new Map(prev).set(peerId, remoteStream));
        });

        peer.on('close', () => {
            destroyPeer(peerId);
        });

        peer.on('error', (err) => {
            console.error('Peer error:', peerId, err);
            destroyPeer(peerId);
        });

        peersRef.current.set(peerId, peer);
    };

    const destroyPeer = (peerId: bigint) => {
        const peer = peersRef.current.get(peerId);
        if (peer) {
            peer.destroy();
            peersRef.current.delete(peerId);
        }
        setRemoteStreams(prev => {
            const next = new Map(prev);
            next.delete(peerId);
            return next;
        });
    };

    // Convert map to array for rendering
    const peersList = Array.from(remoteStreams.entries()).map(([id, stream]) => ({
        peerId: id,
        stream,
        user: usersById.get(id)
    }));

    const toggleMute = () => {
        if (streamRef.current) {
            const track = streamRef.current.getAudioTracks()[0];
            if (track) track.enabled = !track.enabled;
        }
    };

    return {
        localStream,
        peers: peersList,
        toggleMute,
        isConnected: !!localStream
    };
}
