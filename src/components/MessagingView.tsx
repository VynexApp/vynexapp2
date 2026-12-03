import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Forward,
  Info,
  Mic,
  Paperclip,
  Phone,
  Plus,
  Reply,
  Search,
  Send,
  Square,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { CallType, ConversationItem, MessageItem, MessageType, PublicProfile } from '../types/vynex.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import { uploadMedia, useMediaSrc } from '../services/api.ts';
import {
  createGroupConversation,
  deleteChatMessage,
  getOrCreateDirectConversation,
  markMessagesRead,
  reactToMessage,
  searchUsers,
  sendMessage,
  updateGroupSettings,
} from '../services/vynexService.ts';
import { MediaImage, MediaVideo, TranslateInline, VynexAvatar } from './VynexCommon.tsx';

export function MessagingView({
  conversations,
  profilesById,
  initialConversationId,
  onStartCall,
}: {
  conversations: ConversationItem[];
  profilesById: Record<string, PublicProfile>;
  initialConversationId?: string | null;
  onStartCall: (targetUser: PublicProfile, type: CallType) => void;
}) {
  const { onlineUsers, wsSend, wsSubscribe } = useAuth();
  const { profile } = useAuth();
  const { t, formatTime } = useI18n();

  const [selectedId, setSelectedId] = useState<string | null>(initialConversationId || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [msgSearch, setMsgSearch] = useState('');
  const [showMsgSearch, setShowMsgSearch] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [forwardMsg, setForwardMsg] = useState<MessageItem | null>(null);
  const [typingByUser, setTypingByUser] = useState<Record<string, boolean>>({});
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialConversationId) setSelectedId(initialConversationId);
  }, [initialConversationId]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId]
  );

  // Listen to messages inside active conversation
  useEffect(() => {
    if (!activeConv || !profile) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, 'conversations', activeConv.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MessageItem);
        setMessages(list);
        void markMessagesRead(activeConv.id, list, profile.uid);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `conversations/${activeConv.id}/messages`)
    );
    return () => unsub();
  }, [activeConv?.id, profile?.uid]);

  // Subscribe to typing indicator over WebSocket
  useEffect(() => {
    return wsSubscribe((evt) => {
      if (evt.type === 'chat:typing' && evt.conversationId === activeConv?.id && typeof evt.userId === 'string') {
        setTypingByUser((prev) => ({
          ...prev,
          [evt.userId as string]: Boolean(evt.isTyping),
        }));
      }
    });
  }, [activeConv?.id, wsSubscribe]);

  if (!profile) return null;

  const getConversationMeta = (c: ConversationItem) => {
    if (c.isGroup) {
      return {
        title: c.name || 'Group Chat',
        subtitle: `${c.participantIds.length} members`,
        avatar: c.avatarUrl || '',
        peer: null as PublicProfile | null,
      };
    }
    const peerId = c.participantIds.find((id) => id !== profile.uid) || profile.uid;
    const peer = profilesById[peerId] || null;
    return {
      title: peer?.displayName || 'VYNEX Member',
      subtitle: peer ? `@${peer.username}` : '',
      avatar: peer?.avatarUrl || '',
      peer,
    };
  };

  const filteredConversations = conversations.filter((c) => {
    const meta = getConversationMeta(c);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      meta.title.toLowerCase().includes(q) ||
      meta.subtitle.toLowerCase().includes(q) ||
      (c.lastMessageText || '').toLowerCase().includes(q)
    );
  });

  const visibleMessages = msgSearch.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(msgSearch.trim().toLowerCase()))
    : messages;

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !textInput.trim()) return;
    const txt = textInput.trim();
    setTextInput('');
    wsSend({
      type: 'chat:typing',
      conversationId: activeConv.id,
      targetUserIds: activeConv.participantIds,
      isTyping: false,
    });
    await sendMessage({
      conversation: activeConv,
      sender: profile,
      type: 'text',
      content: txt,
      replyToId: replyTo?.id,
      replyToPreview: replyTo ? `${replyTo.senderUsername}: ${replyTo.content}` : undefined,
    });
    setReplyTo(null);
  };

  const handleTyping = (val: string) => {
    setTextInput(val);
    if (!activeConv) return;
    wsSend({
      type: 'chat:typing',
      conversationId: activeConv.id,
      targetUserIds: activeConv.participantIds,
      isTyping: val.trim().length > 0,
    });
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeConv) return;
    setUploading(true);
    try {
      const res = await uploadMedia(file);
      let msgType: MessageType = 'file';
      if (file.type.startsWith('image/')) msgType = 'image';
      else if (file.type.startsWith('video/')) msgType = 'video';
      else if (file.type.startsWith('audio/')) msgType = 'voice';

      await sendMessage({
        conversation: activeConv,
        sender: profile,
        type: msgType,
        content: file.name,
        mediaUrl: res.url,
        fileName: res.fileName,
      });
    } finally {
      setUploading(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (!activeConv) return;
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size > 0) {
          setUploading(true);
          try {
            const up = await uploadMedia(blob, `voice_${Date.now()}.webm`);
            await sendMessage({
              conversation: activeConv,
              sender: profile,
              type: 'voice',
              content: 'Voice message',
              mediaUrl: up.url,
              fileName: up.fileName,
            });
          } finally {
            setUploading(false);
          }
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch {
      // mic permission denied
    }
  };

  const activeMeta = activeConv ? getConversationMeta(activeConv) : null;
  const activeTypingUsers = activeConv
    ? Object.entries(typingByUser)
        .filter(([uid, isT]) => isT && uid !== profile.uid)
        .map(([uid]) => profilesById[uid]?.displayName || 'Someone')
    : [];

  return (
    <div className="h-[calc(100vh-8.5rem)] lg:h-[calc(100vh-3rem)] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
      {/* Left Conversation List */}
      <div
        className={`lg:col-span-4 border-r border-neutral-200 dark:border-neutral-800 flex flex-col min-h-0 ${
          activeConv ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">{t('messages.title')}</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowNewChat(true)}
                title={t('messages.newChat')}
                className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewGroup(true)}
                title={t('messages.newGroup')}
                className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 cursor-pointer"
              >
                <Users className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('messages.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/60">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-neutral-500">
              No conversations yet. Start a chat or create a group.
            </div>
          ) : (
            filteredConversations.map((c) => {
              const meta = getConversationMeta(c);
              const isOnline = meta.peer ? Boolean(onlineUsers[meta.peer.uid]) : false;
              const isSelected = c.id === selectedId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                  }`}
                >
                  <VynexAvatar src={meta.avatar} name={meta.title} size="md" online={isOnline} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate">{meta.title}</p>
                      <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
                        {c.lastMessageAt ? formatTime(c.lastMessageAt.toDate()) : ''}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                      {c.lastMessageText || meta.subtitle}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Stream */}
      <div className={`lg:col-span-8 flex flex-col min-h-0 ${!activeConv ? 'hidden lg:flex' : 'flex'}`}>
        {activeConv && activeMeta ? (
          <>
            {/* Chat Header */}
            <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="lg:hidden p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <VynexAvatar
                  src={activeMeta.avatar}
                  name={activeMeta.title}
                  size="sm"
                  online={activeMeta.peer ? Boolean(onlineUsers[activeMeta.peer.uid]) : false}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{activeMeta.title}</p>
                  <p className="text-xs text-neutral-500 truncate">
                    {activeTypingUsers.length > 0
                      ? `${activeTypingUsers[0]} ${t('messages.typing')}`
                      : activeMeta.peer
                      ? onlineUsers[activeMeta.peer.uid]
                        ? t('messages.online')
                        : `${activeMeta.peer.vynexNumber}`
                      : activeMeta.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMsgSearch((v) => !v)}
                  aria-label="Search messages"
                  className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                </button>
                {activeMeta.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeMeta.peer!, 'voice')}
                      title={t('messages.voiceCall')}
                      className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(activeMeta.peer!, 'video')}
                      title={t('messages.videoCall')}
                      className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-indigo-600 dark:text-indigo-400 cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}
                {activeConv.isGroup && (
                  <button
                    type="button"
                    onClick={() => setShowGroupInfo((v) => !v)}
                    title={t('messages.groupInfo')}
                    className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {showMsgSearch && (
              <div className="px-4 py-2 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
                <input
                  type="text"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Filter messages in this conversation..."
                  className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs"
                />
              </div>
            )}

            {/* Messages list */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-neutral-50/60 dark:bg-neutral-950/60">
              {visibleMessages.map((m) => {
                const mine = m.senderId === profile.uid;
                const readByOther = m.readByIds.some((id) => id !== m.senderId);
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`group relative max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        mine
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-950 dark:text-neutral-50'
                      }`}
                    >
                      {activeConv.isGroup && !mine && (
                        <p className="text-[11px] font-semibold text-indigo-500 mb-0.5">@{m.senderUsername}</p>
                      )}
                      {m.forwardedFrom && (
                        <p className={`text-[10px] italic mb-1 ${mine ? 'text-indigo-200' : 'text-neutral-400'}`}>
                          Forwarded from @{m.forwardedFrom}
                        </p>
                      )}
                      {m.replyToPreview && (
                        <div
                          className={`mb-1.5 px-2.5 py-1 rounded-lg text-xs truncate ${
                            mine ? 'bg-indigo-700/80 text-indigo-100' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          {m.replyToPreview}
                        </div>
                      )}

                      {m.type === 'image' && m.mediaUrl && (
                        <MediaImage
                          src={m.mediaUrl}
                          alt={m.fileName || 'Image'}
                          className="rounded-xl max-h-64 object-cover mb-1.5"
                          fallbackClassName="rounded-xl w-48 h-36 mb-1.5"
                        />
                      )}
                      {m.type === 'video' && m.mediaUrl && (
                        <MediaVideo src={m.mediaUrl} controls className="rounded-xl max-h-64 mb-1.5 bg-black" />
                      )}
                      {m.type === 'voice' && m.mediaUrl && (
                        <MessageAudio src={m.mediaUrl} />
                      )}
                      {m.type === 'file' && m.mediaUrl && (
                        <MessageFileLink src={m.mediaUrl} label={m.fileName || m.content} />
                      )}

                      {(m.type === 'text' || m.type === 'story_reply') && (
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                      )}

                      {/* On-demand Gemini translation */}
                      {(m.type === 'text' || m.type === 'story_reply') && !mine && (
                        <div className="mt-1">
                          <TranslateInline text={m.content} compact />
                        </div>
                      )}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                          mine ? 'text-indigo-200' : 'text-neutral-400'
                        }`}
                      >
                        <span className="tabular-nums">{m.createdAt ? formatTime(m.createdAt.toDate()) : ''}</span>
                        {mine && (readByOther ? <CheckCheck className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />)}
                      </div>

                      {/* Quick message actions */}
                      <div className="hidden group-hover:flex items-center gap-1 mt-1.5 pt-1 border-t border-black/10 dark:border-white/10">
                        {['👍', '❤️', '😂'].map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => reactToMessage(activeConv.id, m, profile.uid, emoji)}
                            className="text-xs hover:scale-110 transition-transform cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          title="Reply"
                          className="p-1 opacity-80 hover:opacity-100 cursor-pointer"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setForwardMsg(m)}
                          title={t('messages.forward')}
                          className="p-1 opacity-80 hover:opacity-100 cursor-pointer"
                        >
                          <Forward className="w-3 h-3" />
                        </button>
                        {mine && (
                          <button
                            type="button"
                            onClick={() => deleteChatMessage(activeConv.id, m.id)}
                            title={t('feed.delete')}
                            className="p-1 opacity-80 hover:opacity-100 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {m.reactions && Object.keys(m.reactions).length > 0 && (
                      <div className="mt-0.5 px-2 text-xs">
                        {Object.values(m.reactions).join(' ')}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Reply Banner */}
            {replyTo && (
              <div className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 flex items-center justify-between text-xs">
                <span className="truncate">
                  {t('messages.replyingTo')} @{replyTo.senderUsername}: {replyTo.content}
                </span>
                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSendText}
              className="p-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2 bg-white dark:bg-neutral-900"
            >
              <label
                title={t('messages.attachFile')}
                className="p-2.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer shrink-0"
              >
                <Paperclip className="w-5 h-5" />
                <input type="file" className="hidden" onChange={handleAttachment} />
              </label>

              <button
                type="button"
                onClick={toggleVoiceRecording}
                title={recording ? t('messages.stopRecording') : t('messages.recordVoice')}
                className={`p-2.5 rounded-xl cursor-pointer shrink-0 ${
                  recording
                    ? 'bg-rose-600 text-white'
                    : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500'
                }`}
              >
                {recording ? <Square className="w-4 h-4" /> : <Mic className="w-5 h-5" />}
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => handleTyping(e.target.value)}
                placeholder={uploading ? 'Uploading media...' : t('messages.typePlaceholder')}
                className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <button
                type="submit"
                disabled={!textInput.trim()}
                aria-label="Send"
                className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <h3 className="font-display text-xl font-bold">{t('messages.title')}</h3>
            <p className="text-sm text-neutral-500 max-w-sm">
              Select a conversation, start a direct chat by username or +§ VYNEX ID, or create a group.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowNewChat(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('messages.newChat')}
              </button>
              <button
                type="button"
                onClick={() => setShowNewGroup(true)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold cursor-pointer"
              >
                {t('messages.newGroup')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* New Direct Chat Modal */}
      {showNewChat && (
        <UserPickerModal
          title={t('messages.newChat')}
          currentUserId={profile.uid}
          multiSelect={false}
          onClose={() => setShowNewChat(false)}
          onConfirm={async (users) => {
            if (users[0]) {
              const conv = await getOrCreateDirectConversation(profile, users[0]);
              setSelectedId(conv.id);
              setShowNewChat(false);
            }
          }}
        />
      )}

      {/* New Group Modal */}
      {showNewGroup && (
        <NewGroupModal
          currentUser={profile}
          onClose={() => setShowNewGroup(false)}
          onCreated={(conv) => {
            setSelectedId(conv.id);
            setShowNewGroup(false);
          }}
        />
      )}

      {/* Forward Message Modal */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">{t('messages.forward')}</h3>
              <button type="button" onClick={() => setForwardMsg(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {conversations.map((c) => {
                const meta = getConversationMeta(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={async () => {
                      await sendMessage({
                        conversation: c,
                        sender: profile,
                        type: forwardMsg.type,
                        content: forwardMsg.content,
                        mediaUrl: forwardMsg.mediaUrl,
                        fileName: forwardMsg.fileName,
                        forwardedFrom: forwardMsg.senderUsername,
                      });
                      setForwardMsg(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-2.5 text-left text-xs font-medium cursor-pointer"
                  >
                    <VynexAvatar src={meta.avatar} name={meta.title} size="xs" />
                    <span className="truncate">{meta.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Group Info & Admin Management Modal */}
      {showGroupInfo && activeConv && activeConv.isGroup && (
        <GroupInfoModal
          conversation={activeConv}
          currentUser={profile}
          profilesById={profilesById}
          onClose={() => setShowGroupInfo(false)}
          onLeft={() => {
            setShowGroupInfo(false);
            setSelectedId(null);
          }}
        />
      )}
    </div>
  );
}

function UserPickerModal({
  title,
  currentUserId,
  multiSelect,
  onClose,
  onConfirm,
}: {
  title: string;
  currentUserId: string;
  multiSelect: boolean;
  onClose: () => void;
  onConfirm: (users: PublicProfile[]) => Promise<void>;
}) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [selected, setSelected] = useState<Record<string, PublicProfile>>({});

  useEffect(() => {
    void searchUsers(term, 30).then((list) =>
      setResults(list.filter((u) => u.uid !== currentUserId))
    );
  }, [term, currentUserId]);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">{title}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          type="text"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search username or +§ VYNEX number..."
          className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
        />

        <div className="max-h-64 overflow-y-auto space-y-1.5">
          {results.map((u) => {
            const isSel = Boolean(selected[u.uid]);
            return (
              <button
                key={u.uid}
                type="button"
                onClick={() => {
                  if (!multiSelect) {
                    void onConfirm([u]);
                  } else {
                    setSelected((prev) => {
                      const next = { ...prev };
                      if (next[u.uid]) delete next[u.uid];
                      else next[u.uid] = u;
                      return next;
                    });
                  }
                }}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition-colors cursor-pointer ${
                  isSel ? 'bg-indigo-50 dark:bg-indigo-950/50' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <VynexAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{u.displayName}</p>
                    <p className="text-xs text-neutral-500 font-mono truncate">
                      @{u.username} · {u.vynexNumber}
                    </p>
                  </div>
                </div>
                {multiSelect && isSel && <Check className="w-4 h-4 text-indigo-600" />}
              </button>
            );
          })}
        </div>

        {multiSelect && (
          <button
            type="button"
            onClick={() => onConfirm(Object.values(selected))}
            className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
          >
            Confirm ({Object.keys(selected).length})
          </button>
        )}
      </div>
    </div>
  );
}

function NewGroupModal({
  currentUser,
  onClose,
  onCreated,
}: {
  currentUser: PublicProfile;
  onClose: () => void;
  onCreated: (conv: ConversationItem) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [term, setTerm] = useState('');
  const [users, setUsers] = useState<PublicProfile[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void searchUsers(term, 25).then((list) =>
      setUsers(list.filter((u) => u.uid !== currentUser.uid))
    );
  }, [term, currentUser.uid]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const conv = await createGroupConversation(currentUser, name, selectedIds);
      onCreated(conv);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleCreate}
        className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">{t('messages.newGroup')}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('messages.groupName')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
        />

        <input
          type="text"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search members..."
          className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-xs"
        />

        <div className="max-h-48 overflow-y-auto space-y-1">
          {users.map((u) => {
            const active = selectedIds.includes(u.uid);
            return (
              <button
                key={u.uid}
                type="button"
                onClick={() =>
                  setSelectedIds((prev) =>
                    prev.includes(u.uid) ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                  )
                }
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left cursor-pointer ${
                  active ? 'bg-indigo-50 dark:bg-indigo-950/50' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <VynexAvatar src={u.avatarUrl} name={u.displayName} size="xs" />
                  <span className="text-xs font-semibold">@{u.username}</span>
                </div>
                {active && <Check className="w-4 h-4 text-indigo-600" />}
              </button>
            );
          })}
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
        >
          {t('messages.createGroup')}
        </button>
      </form>
    </div>
  );
}

function GroupInfoModal({
  conversation,
  currentUser,
  profilesById,
  onClose,
  onLeft,
}: {
  conversation: ConversationItem;
  currentUser: PublicProfile;
  profilesById: Record<string, PublicProfile>;
  onClose: () => void;
  onLeft: () => void;
}) {
  const { t } = useI18n();
  const isGroupAdmin = conversation.adminIds.includes(currentUser.uid);
  const [groupName, setGroupName] = useState(conversation.name || '');
  const [showAddMember, setShowAddMember] = useState(false);

  const handleRename = async () => {
    if (!isGroupAdmin || !groupName.trim()) return;
    await updateGroupSettings(conversation.id, { name: groupName.trim().slice(0, 80) });
  };

  const handleRemoveMember = async (uid: string) => {
    if (!isGroupAdmin || uid === currentUser.uid) return;
    await updateGroupSettings(conversation.id, {
      participantIds: conversation.participantIds.filter((id) => id !== uid),
      adminIds: conversation.adminIds.filter((id) => id !== uid),
    });
  };

  const handleLeave = async () => {
    const nextParticipants = conversation.participantIds.filter((id) => id !== currentUser.uid);
    const nextAdmins = conversation.adminIds.filter((id) => id !== currentUser.uid);
    if (nextAdmins.length === 0 && nextParticipants.length > 0) {
      nextAdmins.push(nextParticipants[0]);
    }
    await updateGroupSettings(conversation.id, {
      participantIds: nextParticipants,
      adminIds: nextAdmins,
    });
    onLeft();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">{t('messages.groupInfo')}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {isGroupAdmin ? (
          <div className="flex gap-2">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm"
            />
            <button
              type="button"
              onClick={handleRename}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
            >
              {t('common.save')}
            </button>
          </div>
        ) : (
          <p className="text-sm font-semibold">{conversation.name}</p>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500">
              Members ({conversation.participantIds.length})
            </span>
            {isGroupAdmin && (
              <button
                type="button"
                onClick={() => setShowAddMember(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {t('messages.addMember')}
              </button>
            )}
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5">
            {conversation.participantIds.map((uid) => {
              const member = profilesById[uid];
              const isAdminMember = conversation.adminIds.includes(uid);
              return (
                <div key={uid} className="flex items-center justify-between py-1.5">
                  <div className="flex items-center gap-2.5">
                    <VynexAvatar src={member?.avatarUrl} name={member?.displayName || uid} size="xs" />
                    <div>
                      <p className="text-xs font-semibold">{member?.displayName || uid}</p>
                      <p className="text-[11px] text-neutral-500">
                        @{member?.username || uid} {isAdminMember ? '· Admin' : ''}
                      </p>
                    </div>
                  </div>
                  {isGroupAdmin && uid !== currentUser.uid && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(uid)}
                      className="text-xs text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={handleLeave}
          className="w-full py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-semibold cursor-pointer"
        >
          {t('messages.leaveGroup')}
        </button>

        {showAddMember && (
          <UserPickerModal
            title={t('messages.addMember')}
            currentUserId={currentUser.uid}
            multiSelect
            onClose={() => setShowAddMember(false)}
            onConfirm={async (added) => {
              const merged = Array.from(
                new Set([...conversation.participantIds, ...added.map((u) => u.uid)])
              ).slice(0, 20);
              await updateGroupSettings(conversation.id, { participantIds: merged });
              setShowAddMember(false);
            }}
          />
        )}
      </div>
    </div>
  );
}

function MessageAudio({ src }: { src: string }) {
  const resolved = useMediaSrc(src);
  if (!resolved) {
    return <div className="h-9 w-48 rounded-lg bg-black/15 dark:bg-white/10 animate-pulse mb-1" />;
  }
  return <audio src={resolved} controls className="max-w-full h-9 mb-1" />;
}

function MessageFileLink({ src, label }: { src: string; label: string }) {
  const resolved = useMediaSrc(src);
  return (
    <a
      href={resolved || '#'}
      download={label}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 underline text-xs mb-1"
    >
      <FileText className="w-4 h-4" />
      {label}
    </a>
  );
}
