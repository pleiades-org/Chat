import { useEffect } from 'react';
import { useNotifications } from './useNotifications';
import { useNotificationSettingsStore } from '../stores/notificationSettingsStore';

function playNotificationSound() {
  try {
    const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    const context = new AudioContextCtor();
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = 'triangle';
    oscillator.frequency.value = 880;
    gainNode.gain.value = 0.06;

    oscillator.connect(gainNode);
    gainNode.connect(context.destination);

    const now = context.currentTime;
    oscillator.start(now);
    oscillator.stop(now + 0.09);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    window.setTimeout(() => {
      void context.close().catch(() => undefined);
    }, 250);
  } catch {
    // Ignore browsers that block autoplay or WebAudio.
  }
}

export function useNotificationDelivery() {
  const { notifications, currentUser } = useNotifications();
  const desktopEnabled = useNotificationSettingsStore((state) => state.desktopEnabled);
  const soundEnabled = useNotificationSettingsStore((state) => state.soundEnabled);
  const deliveredByUser = useNotificationSettingsStore((state) => state.deliveredByUser);
  const markDelivered = useNotificationSettingsStore((state) => state.markDelivered);

  useEffect(() => {
    if (!currentUser) return;

    const userKey = currentUser.id.toString();
    const delivered = deliveredByUser[userKey] || {};

    const newUnread = notifications.filter((item) => !item.isRead && !delivered[item.id]);
    if (newUnread.length === 0) return;

    markDelivered(userKey, newUnread.map((item) => item.id));

    if (soundEnabled) {
      playNotificationSound();
    }

    if (!desktopEnabled || typeof Notification === 'undefined') {
      return;
    }

    if (Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined);
      return;
    }

    if (Notification.permission !== 'granted') {
      return;
    }

    for (const item of newUnread.slice(0, 3)) {
      const notification = new Notification(item.title, {
        body: item.body,
        tag: item.id,
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
      };

      window.setTimeout(() => notification.close(), 8000);
    }
  }, [currentUser, deliveredByUser, desktopEnabled, markDelivered, notifications, soundEnabled]);
}
