import type { Timestamp } from 'firebase/firestore';

export type AppTheme = 'light' | 'dark' | 'system';
export type PostType = 'text' | 'photo' | 'video' | 'short_video';
export type StoryType = 'photo' | 'video' | 'text';
export type StoryPrivacy = 'everyone' | 'followers' | 'close_friends' | 'selected';
export type MessageType = 'text' | 'image' | 'video' | 'file' | 'voice' | 'story_reply';
export type CallType = 'voice' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'rejected';

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  coverUrl?: string;
  vynexNumber: string;
  vynexDigits: string;
  isPrivate: boolean;
  isSuspended: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  videosCount: number;
  language: string;
  showOnlineStatus: boolean;
  onlineAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PrivateAccount {
  uid: string;
  email: string;
  onboardingCompleted: boolean;
  translationLanguage: string;
  autoDetectLang: boolean;
  theme: AppTheme;
  timeFormat: '12h' | '24h';
  whoCanMessage: 'everyone' | 'followers';
  storyVisibility: 'everyone' | 'followers' | 'close_friends';
  readReceipts: boolean;
  notifLikes?: boolean;
  notifComments?: boolean;
  notifFollowers?: boolean;
  notifMessages?: boolean;
  notifCalls?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatar?: string;
  authorIsPrivate: boolean;
  type: PostType;
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  hashtags: string[];
  likesCount: number;
  commentsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CommentItem {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatar?: string;
  parentId?: string;
  content: string;
  createdAt: Timestamp;
}

export interface FollowRecord {
  id: string;
  followerId: string;
  followingId: string;
  followerUsername?: string;
  followerDisplayName?: string;
  followerAvatar?: string;
  followingUsername?: string;
  followingDisplayName?: string;
  followingAvatar?: string;
  status: 'accepted' | 'pending';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StoryItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatar?: string;
  type: StoryType;
  mediaUrl?: string;
  textContent?: string;
  bgColor?: string;
  privacy: StoryPrivacy;
  allowedUserIds: string[];
  viewsCount: number;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface StoryViewItem {
  storyId: string;
  viewerId: string;
  viewerUsername: string;
  viewerAvatar?: string;
  reaction?: string;
  viewedAt: Timestamp;
}

export interface ConversationItem {
  id: string;
  isGroup: boolean;
  name?: string;
  avatarUrl?: string;
  createdBy: string;
  participantIds: string[];
  adminIds: string[];
  lastMessageText?: string;
  lastMessageType?: string;
  lastMessageSenderId?: string;
  lastMessageAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderUsername: string;
  senderAvatar?: string;
  type: MessageType;
  content: string;
  mediaUrl?: string;
  fileName?: string;
  replyToId?: string;
  replyToPreview?: string;
  forwardedFrom?: string;
  reactions?: Record<string, string>;
  readByIds: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  callerAvatar?: string;
  calleeName: string;
  calleeAvatar?: string;
  type: CallType;
  status: CallStatus;
  offerSdp?: string;
  answerSdp?: string;
  durationSeconds: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NotificationItem {
  id: string;
  userId: string;
  actorId: string;
  actorUsername?: string;
  actorAvatar?: string;
  type:
    | 'follow'
    | 'follow_request'
    | 'like'
    | 'comment'
    | 'story_reply'
    | 'message'
    | 'incoming_call'
    | 'missed_call'
    | 'group_invite'
    | 'pulse_like'
    | 'pulse_reply'
    | 'pulse_repost';
  entityId?: string;
  title: string;
  body?: string;
  isRead: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  targetType: 'user' | 'post' | 'comment' | 'pulse' | 'topic_message';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type PulseRepostType = 'none' | 'repost' | 'quote';

export interface PulseItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatar?: string;
  authorIsPrivate: boolean;
  text: string;
  mediaUrl?: string;
  hashtags: string[];
  repostType: PulseRepostType;
  repostOfId?: string;
  repostAuthorUsername?: string;
  repostAuthorDisplayName?: string;
  repostText?: string;
  repostMediaUrl?: string;
  likesCount: number;
  repliesCount: number;
  repostsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PulseReplyItem {
  id: string;
  pulseId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatar?: string;
  parentReplyId?: string;
  content: string;
  createdAt: Timestamp;
}

export interface TopicChannelItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  isPublic: boolean;
  createdBy: string;
  createdByUsername: string;
  messagesCount: number;
  lastMessageText?: string;
  lastMessageUsername?: string;
  lastMessageAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TopicMessageItem {
  id: string;
  channelId: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatar?: string;
  content: string;
  mediaUrl?: string;
  replyToId?: string;
  replyToPreview?: string;
  createdAt: Timestamp;
}
