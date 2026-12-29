import { useEffect, useRef, useState } from 'react';
import roverIcon from '../assets/icon/thennai-rover-icon.svg';
import { useConnectivity } from '../context/ConnectivityContext.jsx';

const VIDEO_RETRY_BASE_MS = 2000;
const VIDEO_RETRY_MAX_MS = 30000;

function isVideoTagUrl(url) {
  const lower = url.toLowerCase();
  return (
    lower.includes('.m3u8') ||
    lower.includes('.mp4') ||
    lower.includes('.webm') ||
    lower.includes('webrtc')
  );
}

/**
 * Center live video viewport.
 * Loads video ONLY when connectivity status is GOOD and VITE_VIDEO_URL is set.
 * Never loads or stalls controls on weak/offline links.
 */
export default function VideoStream() {
  const { status, latencyMs } = useConnectivity();
  const rawUrl = (import.meta.env.VITE_VIDEO_URL || '').trim();
  const shouldStream = status === 'good' && Boolean(rawUrl);

  const [streamState, setStreamState] = useState('idle'); // idle | loading | live | reconnecting
  const [attempt, setAttempt] = useState(0);
  const retryTimerRef = useRef(null);

  useEffect(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    if (!shouldStream) {
      setStreamState('idle');
      setAttempt(0);
      return undefined;
    }

    setStreamState('loading');
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [shouldStream]);

  const scheduleReconnect = () => {
    if (!shouldStream) return;
    setStreamState('reconnecting');
    const nextAttempt = attempt + 1;
    const delay = Math.min(
      VIDEO_RETRY_MAX_MS,
      VIDEO_RETRY_BASE_MS * Math.pow(2, Math.min(4, attempt))
    );
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
    }
    retryTimerRef.current = window.setTimeout(() => {
      setAttempt(nextAttempt);
      setStreamState('loading');
    }, delay);
  };

  if (!shouldStream) {
    return (
      <div className="video-panel video-panel--offline" aria-label="Video stream offline">
        <img className="video-placeholder__icon" src={roverIcon} alt="" />
        <p className="video-placeholder__title">Video off. Bluetooth control active</p>
        <p className="video-placeholder__sub">
          {!rawUrl
            ? 'Set VITE_VIDEO_URL to enable live rover camera when online.'
            : 'Saving data and keeping controls responsive.'}
        </p>
      </div>
    );
  }

  const streamUrl = attempt > 0
    ? `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}retry=${attempt}`
    : rawUrl;
  const useVideoEl = isVideoTagUrl(rawUrl);

  return (
    <div className="video-panel video-panel--live" aria-label="Rover live camera">
      <div className="video-overlay-top">
        <span className="video-live-badge">
          <span className="video-live-badge__dot" aria-hidden="true" />
          <span>{streamState === 'reconnecting' ? 'RECONNECTING' : 'LIVE'}</span>
        </span>
        {latencyMs !== null ? (
          <span className="video-latency-badge">{latencyMs} ms</span>
        ) : null}
      </div>

      {useVideoEl ? (
        <video
          key={streamUrl}
          className="video-media"
          src={streamUrl}
          autoPlay
          playsInline
          muted
          onPlaying={() => setStreamState('live')}
          onError={scheduleReconnect}
        />
      ) : (
        <img
          key={streamUrl}
          className="video-media"
          src={streamUrl}
          alt="Rover front camera stream"
          onLoad={() => setStreamState('live')}
          onError={scheduleReconnect}
        />
      )}

      {streamState === 'reconnecting' ? (
        <div className="video-reconnect-banner" role="status">
          Reconnecting video...
        </div>
      ) : null}
    </div>
  );
}
