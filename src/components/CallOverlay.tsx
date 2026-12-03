import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import type { CallRecord, CallType, PublicProfile } from '../types/vynex.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { fetchRtcConfig } from '../services/api.ts';
import {
  addIceCandidate,
  createCallRecord,
  updateCallState,
} from '../services/vynexService.ts';
import { VynexAvatar } from './VynexCommon.tsx';

export interface ActiveCallSession {
  callId: string;
  role: 'caller' | 'callee';
  type: CallType;
  peerName: string;
  peerAvatar?: string;
  record?: CallRecord;
}

export function useWebRtcCalls(currentUser: PublicProfile | null) {
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [callHistory, setCallHistory] = useState<CallRecord[]>([]);
  const [callError, setCallError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connectionState, setConnectionState] = useState<string>('connecting');

  // Listen to incoming & historical calls for currentUser
  useEffect(() => {
    if (!currentUser) return;
    let outgoing: CallRecord[] = [];
    let incomingList: CallRecord[] = [];

    const syncCalls = () => {
      const mergedMap = new Map<string, CallRecord>();
      for (const c of [...outgoing, ...incomingList]) {
        mergedMap.set(c.id, c);
      }
      const mine = Array.from(mergedMap.values()).sort(
        (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
      );
      setCallHistory(mine);

      const ringingForMe = mine.find(
        (c) => c.calleeId === currentUser.uid && c.status === 'ringing'
      );
      if (ringingForMe && activeCall?.callId !== ringingForMe.id) {
        setIncomingCall(ringingForMe);
      } else if (!ringingForMe) {
        setIncomingCall(null);
      }
    };

    const unsubCaller = onSnapshot(
      query(collection(db, 'calls'), where('callerId', '==', currentUser.uid)),
      (snap) => {
        outgoing = snap.docs.map((d) => d.data() as CallRecord);
        syncCalls();
      },
      () => {}
    );

    const unsubCallee = onSnapshot(
      query(collection(db, 'calls'), where('calleeId', '==', currentUser.uid)),
      (snap) => {
        incomingList = snap.docs.map((d) => d.data() as CallRecord);
        syncCalls();
      },
      () => {}
    );

    return () => {
      unsubCaller();
      unsubCallee();
    };
  }, [currentUser?.uid, activeCall?.callId]);

  const cleanupPeer = () => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
  };

  const setupPeerConnection = async (callId: string, type: CallType, facingMode: 'user' | 'environment' = 'user') => {
    const rtcCfg = await fetchRtcConfig();
    const pc = new RTCPeerConnection({ iceServers: rtcCfg.iceServers });
    pcRef.current = pc;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === 'video' ? { facingMode } : false,
    });
    localStreamRef.current = stream;
    setLocalStream(stream);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    const remote = new MediaStream();
    remoteStreamRef.current = remote;
    setRemoteStream(remote);

    pc.ontrack = (evt) => {
      evt.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
      setRemoteStream(new MediaStream(remote.getTracks()));
    };

    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
    };

    pc.onicecandidate = (evt) => {
      if (evt.candidate && currentUser) {
        void addIceCandidate(callId, currentUser.uid, evt.candidate.toJSON());
      }
    };

    return pc;
  };

  // Watch active call document & remote ICE candidates
  useEffect(() => {
    if (!activeCall || !currentUser) return;
    const processedCandidates = new Set<string>();
    let answerApplied = false;

    const unsubCall = onSnapshot(doc(db, 'calls', activeCall.callId), async (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as CallRecord;
      setActiveCall((prev) => (prev ? { ...prev, record: data } : null));

      if (data.status === 'ended' || data.status === 'rejected' || data.status === 'missed') {
        cleanupPeer();
        setActiveCall(null);
        return;
      }

      if (activeCall.role === 'caller' && data.answerSdp && !answerApplied && pcRef.current) {
        answerApplied = true;
        try {
          await pcRef.current.setRemoteDescription(JSON.parse(data.answerSdp));
        } catch {
          // ignore
        }
      }
    });

    const unsubCand = onSnapshot(
      collection(db, 'calls', activeCall.callId, 'candidates'),
      async (snap) => {
        for (const docSnap of snap.docs) {
          if (processedCandidates.has(docSnap.id)) continue;
          processedCandidates.add(docSnap.id);
          const candData = docSnap.data() as { senderId: string; candidateJson: string };
          if (candData.senderId !== currentUser.uid && pcRef.current) {
            try {
              await pcRef.current.addIceCandidate(JSON.parse(candData.candidateJson));
            } catch {
              // ignore
            }
          }
        }
      }
    );

    return () => {
      unsubCall();
      unsubCand();
    };
  }, [activeCall?.callId, currentUser?.uid]);

  const startCall = async (target: PublicProfile, type: CallType) => {
    if (!currentUser) return;
    setCallError(null);
    try {
      const rtcCfg = await fetchRtcConfig();
      const pc = new RTCPeerConnection({ iceServers: rtcCfg.iceServers });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video' ? { facingMode: 'user' } : false,
      });
      pcRef.current = pc;
      localStreamRef.current = stream;
      setLocalStream(stream);
      stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);
      pc.ontrack = (evt) => {
        evt.streams[0]?.getTracks().forEach((t) => remote.addTrack(t));
        setRemoteStream(new MediaStream(remote.getTracks()));
      };
      pc.onconnectionstatechange = () => setConnectionState(pc.connectionState);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const callId = await createCallRecord({
        caller: currentUser,
        callee: target,
        type,
        offerSdp: JSON.stringify(offer),
      });

      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          void addIceCandidate(callId, currentUser.uid, evt.candidate.toJSON());
        }
      };

      setActiveCall({
        callId,
        role: 'caller',
        type,
        peerName: target.displayName,
        peerAvatar: target.avatarUrl,
      });
    } catch (err) {
      cleanupPeer();
      setCallError(err instanceof Error ? err.message : 'Unable to start call (microphone/camera permission required).');
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingCall || !currentUser) return;
    setCallError(null);
    try {
      const pc = await setupPeerConnection(incomingCall.id, incomingCall.type);
      if (incomingCall.offerSdp) {
        await pc.setRemoteDescription(JSON.parse(incomingCall.offerSdp));
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await updateCallState(incomingCall.id, {
        status: 'active',
        answerSdp: JSON.stringify(answer),
      });
      setActiveCall({
        callId: incomingCall.id,
        role: 'callee',
        type: incomingCall.type,
        peerName: incomingCall.callerName,
        peerAvatar: incomingCall.callerAvatar,
        record: incomingCall,
      });
      setIncomingCall(null);
    } catch (err) {
      cleanupPeer();
      setCallError(err instanceof Error ? err.message : 'Failed to accept call');
    }
  };

  const rejectIncomingCall = async () => {
    if (!incomingCall) return;
    await updateCallState(incomingCall.id, { status: 'rejected' });
    setIncomingCall(null);
  };

  const endActiveCall = async (durationSeconds: number) => {
    if (!activeCall) return;
    const status =
      activeCall.record?.status === 'ringing' && activeCall.role === 'caller' ? 'missed' : 'ended';
    await updateCallState(activeCall.callId, { status, durationSeconds });
    cleanupPeer();
    setActiveCall(null);
  };

  const switchCamera = async () => {
    if (!localStreamRef.current || !pcRef.current || activeCall?.type !== 'video') return;
    const videoTrack = localStreamRef.current.getVideoTracks()[0];
    if (!videoTrack) return;
    const settings = videoTrack.getSettings();
    const nextFacing = settings.facingMode === 'environment' ? 'user' : 'environment';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
        videoTrack.stop();
        localStreamRef.current.removeTrack(videoTrack);
        localStreamRef.current.addTrack(newTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
    } catch {
      // single camera device
    }
  };

  return {
    incomingCall,
    activeCall,
    callHistory,
    localStream,
    remoteStream,
    connectionState,
    callError,
    clearCallError: () => setCallError(null),
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    switchCamera,
  };
}

export function CallOverlay({
  incomingCall,
  activeCall,
  localStream,
  remoteStream,
  connectionState,
  onAccept,
  onReject,
  onEnd,
  onSwitchCamera,
}: {
  incomingCall: CallRecord | null;
  activeCall: ActiveCallSession | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  connectionState: string;
  onAccept: () => void;
  onReject: () => void;
  onEnd: (durationSeconds: number) => void;
  onSwitchCamera: () => void;
}) {
  const { t } = useI18n();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!activeCall || activeCall.record?.status !== 'active') {
      setSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [activeCall?.callId, activeCall?.record?.status]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const toggleMic = () => {
    localStream?.getAudioTracks().forEach((tr) => {
      tr.enabled = muted;
    });
    setMuted((m) => !m);
  };

  const toggleCam = () => {
    localStream?.getVideoTracks().forEach((tr) => {
      tr.enabled = camOff;
    });
    setCamOff((c) => !c);
  };

  const formatDuration = (total: number) => {
    const m = Math.floor(total / 60).toString().padStart(2, '0');
    const s = (total % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  if (incomingCall && !activeCall) {
    return (
      <div className="fixed inset-0 z-50 bg-neutral-950/95 text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-sm w-full text-center space-y-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            {incomingCall.type === 'video' ? t('calls.incomingVideo') : t('calls.incomingVoice')}
          </p>
          <div className="flex justify-center">
            <VynexAvatar src={incomingCall.callerAvatar} name={incomingCall.callerName} size="xl" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold">{incomingCall.callerName}</h2>
            <p className="text-sm text-neutral-400 mt-1">VYNEX WebRTC Encrypted</p>
          </div>
          <div className="flex items-center justify-center gap-8 pt-6">
            <button
              type="button"
              onClick={onReject}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center cursor-pointer"
              aria-label={t('calls.reject')}
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAccept}
              className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center cursor-pointer"
              aria-label={t('calls.accept')}
            >
              {incomingCall.type === 'video' ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const isVideo = activeCall.type === 'video';

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950 text-white flex flex-col">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {isVideo ? (
        <div className="relative flex-1 bg-black overflow-hidden">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />

          {/* Local PIP preview */}
          <div className="absolute top-4 right-4 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border border-white/20 bg-neutral-900 shadow-xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          </div>

          <div className="absolute top-5 left-5 px-3.5 py-2 rounded-xl bg-black/50 backdrop-blur-md">
            <p className="text-sm font-semibold">{activeCall.peerName}</p>
            <p className="text-xs text-neutral-300 tabular-nums">
              {activeCall.record?.status === 'active'
                ? `${formatDuration(seconds)} · ${connectionState}`
                : t('calls.calling')}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5">
          <VynexAvatar src={activeCall.peerAvatar} name={activeCall.peerName} size="xl" />
          <div>
            <h2 className="font-display text-2xl font-bold">{activeCall.peerName}</h2>
            <p className="text-sm text-neutral-400 mt-1 tabular-nums">
              {activeCall.record?.status === 'active'
                ? `${formatDuration(seconds)} · ${connectionState}`
                : t('calls.calling')}
            </p>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="p-6 bg-neutral-900/90 border-t border-white/10 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={toggleMic}
          title={muted ? t('calls.unmute') : t('calls.mute')}
          className={`p-4 rounded-full cursor-pointer ${muted ? 'bg-white text-neutral-950' : 'bg-neutral-800 hover:bg-neutral-700'}`}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {isVideo && (
          <>
            <button
              type="button"
              onClick={toggleCam}
              title={camOff ? t('calls.cameraOn') : t('calls.cameraOff')}
              className={`p-4 rounded-full cursor-pointer ${camOff ? 'bg-white text-neutral-950' : 'bg-neutral-800 hover:bg-neutral-700'}`}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onSwitchCamera}
              title={t('calls.switchCamera')}
              className="p-4 rounded-full bg-neutral-800 hover:bg-neutral-700 cursor-pointer"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => onEnd(seconds)}
          title={t('calls.end')}
          className="p-4 rounded-full bg-rose-600 hover:bg-rose-500 cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
