import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  CallType,
  CommentItem,
  ConversationItem,
  FollowRecord,
  MessageItem,
  MessageType,
  NotificationItem,
  PostItem,
  PostType,
  PrivateAccount,
  PublicProfile,
  PulseItem,
  PulseReplyItem,
  ReportItem,
  StoryItem,
  StoryPrivacy,
  StoryType,
  StoryViewItem,
  TopicChannelItem,
  TopicMessageItem,
} from '../types/vynex.ts';

export function randomId(prefix = 'vx'): string {
  const arr = new Uint8Array(10);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function formatVynexNumberFromDigits(digits: string): string {
  const d = digits.replace(/\D/g, '').slice(0, 12).padEnd(12, '0');
  return `+§ ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10, 12)}`;
}

function generateCandidateDigits(): string {
  const arr = new Uint8Array(12);
  crypto.getRandomValues(arr);
  const prefix = ['21', '24', '27', '33', '42', '58'][arr[0] % 6];
  let rest = '';
  for (let i = 2; i < 12; i++) {
    rest += String(arr[i] % 10);
  }
  return `${prefix}${rest}`;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    return !snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
  }
}

export async function createUserProfileWithUniqueVynexNumber(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  language: string;
}): Promise<{ profile: PublicProfile; account: PrivateAccount }> {
  const cleanUsername = params.username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
    throw new Error('Username must be 3–30 characters using lowercase letters, numbers, or underscores.');
  }
  const cleanDisplay = params.displayName.trim().slice(0, 60);
  if (!cleanDisplay) {
    throw new Error('Display name is required.');
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const digits = generateCandidateDigits();
    const formatted = formatVynexNumberFromDigits(digits);

    try {
      await runTransaction(db, async (tx) => {
        const usernameRef = doc(db, 'usernames', cleanUsername);
        const numberRef = doc(db, 'vynexNumbers', digits);
        const profileRef = doc(db, 'users', params.uid);
        const privateRef = doc(db, 'users', params.uid, 'private', 'account');

        const [uSnap, nSnap] = await Promise.all([tx.get(usernameRef), tx.get(numberRef)]);
        if (uSnap.exists()) {
          throw new Error('USERNAME_TAKEN');
        }
        if (nSnap.exists()) {
          throw new Error('NUMBER_COLLISION');
        }

        const nowTs = serverTimestamp();

        tx.set(usernameRef, {
          uid: params.uid,
          username: cleanUsername,
          createdAt: nowTs,
        });

        tx.set(numberRef, {
          uid: params.uid,
          digits,
          formatted,
          createdAt: nowTs,
        });

        tx.set(profileRef, {
          uid: params.uid,
          username: cleanUsername,
          displayName: cleanDisplay,
          bio: params.bio.trim().slice(0, 300),
          avatarUrl: params.avatarUrl.slice(0, 500),
          coverUrl: '',
          vynexNumber: formatted,
          vynexDigits: digits,
          isPrivate: false,
          isSuspended: false,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          videosCount: 0,
          language: params.language || 'en',
          showOnlineStatus: true,
          onlineAt: nowTs,
          createdAt: nowTs,
          updatedAt: nowTs,
        });

        tx.set(privateRef, {
          uid: params.uid,
          email: params.email,
          onboardingCompleted: true,
          translationLanguage: params.language || 'en',
          autoDetectLang: true,
          theme: 'system',
          timeFormat: '24h',
          whoCanMessage: 'everyone',
          storyVisibility: 'everyone',
          readReceipts: true,
          notifLikes: true,
          notifComments: true,
          notifFollowers: true,
          notifMessages: true,
          notifCalls: true,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      });

      const [pSnap, aSnap] = await Promise.all([
        getDoc(doc(db, 'users', params.uid)),
        getDoc(doc(db, 'users', params.uid, 'private', 'account')),
      ]);
      return {
        profile: pSnap.data() as PublicProfile,
        account: aSnap.data() as PrivateAccount,
      };
    } catch (err) {
      if (err instanceof Error && err.message === 'NUMBER_COLLISION') {
        continue;
      }
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        throw new Error('This username is already taken.');
      }
      handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
    }
  }
  throw new Error('Could not allocate a unique VYNEX number. Please retry.');
}

export async function getUserProfile(uid: string): Promise<PublicProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as PublicProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function getPrivateAccount(uid: string): Promise<PrivateAccount | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'account'));
    return snap.exists() ? (snap.data() as PrivateAccount) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/private/account`);
  }
}

export async function checkIsAdmin(
  uid: string,
  email?: string | null,
  emailVerified?: boolean
): Promise<boolean> {
  const verified = emailVerified ?? auth.currentUser?.emailVerified ?? false;
  if (email?.trim().toLowerCase() === 'zelalcitil21@gmail.com' && verified) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function updateMyProfile(
  uid: string,
  updates: Partial<
    Pick<
      PublicProfile,
      'displayName' | 'bio' | 'avatarUrl' | 'coverUrl' | 'isPrivate' | 'language' | 'showOnlineStatus'
    >
  >
): Promise<void> {
  try {
    const current = await getUserProfile(uid);
    if (!current) throw new Error('Profile not found');
    await updateDoc(doc(db, 'users', uid), {
      displayName: (updates.displayName ?? current.displayName).trim().slice(0, 60),
      bio: (updates.bio ?? current.bio ?? '').trim().slice(0, 300),
      avatarUrl: (updates.avatarUrl ?? current.avatarUrl ?? '').slice(0, 500),
      coverUrl: (updates.coverUrl ?? current.coverUrl ?? '').slice(0, 500),
      isPrivate: updates.isPrivate ?? current.isPrivate,
      language: updates.language ?? current.language,
      showOnlineStatus: updates.showOnlineStatus ?? current.showOnlineStatus,
      onlineAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updatePrivateSettings(
  uid: string,
  updates: Partial<
    Pick<
      PrivateAccount,
      | 'translationLanguage'
      | 'autoDetectLang'
      | 'theme'
      | 'timeFormat'
      | 'whoCanMessage'
      | 'storyVisibility'
      | 'readReceipts'
      | 'notifLikes'
      | 'notifComments'
      | 'notifFollowers'
      | 'notifMessages'
      | 'notifCalls'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'account'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/account`);
  }
}

export async function searchUsers(term: string, maxResults = 25): Promise<PublicProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('isSuspended', '==', false), limit(100))
    );
    const all = snap.docs.map((d) => d.data() as PublicProfile);
    const clean = term.trim().toLowerCase();
    const digitsOnly = term.replace(/\D/g, '');
    if (!clean) return all.slice(0, maxResults);
    return all
      .filter(
        (u) =>
          u.username.toLowerCase().includes(clean) ||
          u.displayName.toLowerCase().includes(clean) ||
          u.vynexNumber.toLowerCase().includes(clean) ||
          (digitsOnly.length >= 3 && u.vynexDigits.includes(digitsOnly))
      )
      .slice(0, maxResults);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function createPost(params: {
  author: PublicProfile;
  type: PostType;
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  hashtags: string[];
}): Promise<string> {
  const postId = randomId('post');
  const cleanTags = params.hashtags
    .map((h) => h.replace(/^#/, '').trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 10);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'posts', postId), {
      id: postId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatar: params.author.avatarUrl || '',
      authorIsPrivate: params.author.isPrivate,
      type: params.type,
      mediaUrl: params.mediaUrl,
      thumbnailUrl: params.thumbnailUrl || '',
      caption: params.caption.trim().slice(0, 2000),
      hashtags: cleanTags,
      likesCount: 0,
      commentsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', params.author.uid), {
      postsCount: (params.author.postsCount || 0) + 1,
      videosCount:
        params.type === 'short_video' || params.type === 'video'
          ? (params.author.videosCount || 0) + 1
          : params.author.videosCount || 0,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
  }
}

export async function deletePost(post: PostItem, actor: PublicProfile): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'posts', post.id));
    if (post.authorId === actor.uid) {
      batch.update(doc(db, 'users', actor.uid), {
        postsCount: Math.max(0, (actor.postsCount || 1) - 1),
        videosCount:
          post.type === 'short_video' || post.type === 'video'
            ? Math.max(0, (actor.videosCount || 1) - 1)
            : actor.videosCount || 0,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
  }
}

export async function togglePostLike(
  post: PostItem,
  actor: PublicProfile,
  currentlyLiked: boolean
): Promise<boolean> {
  const likeRef = doc(db, 'posts', post.id, 'likes', actor.uid);
  const postRef = doc(db, 'posts', post.id);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(postRef, {
        likesCount: Math.max(0, post.likesCount - 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: actor.uid,
        postId: post.id,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: post.likesCount + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (!currentlyLiked && post.authorId !== actor.uid) {
      await createNotification({
        userId: post.authorId,
        actor,
        type: 'like',
        entityId: post.id,
        title: `@${actor.username} liked your post`,
        body: post.caption.slice(0, 120),
      });
    }
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes/${actor.uid}`);
  }
}

export async function toggleSavePost(
  uid: string,
  postId: string,
  currentlySaved: boolean
): Promise<boolean> {
  const ref = doc(db, 'users', uid, 'savedPosts', postId);
  try {
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      userId: uid,
      postId,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/savedPosts/${postId}`);
  }
}

export async function addComment(params: {
  post: PostItem;
  author: PublicProfile;
  content: string;
  parentId?: string;
}): Promise<void> {
  const commentId = randomId('cmt');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'posts', params.post.id, 'comments', commentId), {
      id: commentId,
      postId: params.post.id,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatar: params.author.avatarUrl || '',
      parentId: params.parentId || '',
      content: params.content.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'posts', params.post.id), {
      commentsCount: (params.post.commentsCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (params.post.authorId !== params.author.uid) {
      await createNotification({
        userId: params.post.authorId,
        actor: params.author,
        type: 'comment',
        entityId: params.post.id,
        title: `@${params.author.username} commented on your post`,
        body: params.content.slice(0, 140),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${params.post.id}/comments/${commentId}`);
  }
}

export async function deleteComment(post: PostItem, commentId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'posts', post.id, 'comments', commentId));
    batch.update(doc(db, 'posts', post.id), {
      commentsCount: Math.max(0, (post.commentsCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}/comments/${commentId}`);
  }
}

export async function fetchComments(postId: string): Promise<CommentItem[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'posts', postId, 'comments'),
        where('postId', '==', postId),
        limit(100)
      )
    );
    return snap.docs
      .map((d) => d.data() as CommentItem)
      .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `posts/${postId}/comments`);
  }
}

export async function followUser(follower: PublicProfile, target: PublicProfile): Promise<'accepted' | 'pending'> {
  const followId = `${follower.uid}_${target.uid}`;
  const status: 'accepted' | 'pending' = target.isPrivate ? 'pending' : 'accepted';
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'follows', followId), {
      id: followId,
      followerId: follower.uid,
      followingId: target.uid,
      followerUsername: follower.username,
      followerDisplayName: follower.displayName,
      followerAvatar: follower.avatarUrl || '',
      followingUsername: target.username,
      followingDisplayName: target.displayName,
      followingAvatar: target.avatarUrl || '',
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (status === 'accepted') {
      batch.update(doc(db, 'users', target.uid), {
        followersCount: (target.followersCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', follower.uid), {
        followingCount: (follower.followingCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await createNotification({
      userId: target.uid,
      actor: follower,
      type: status === 'pending' ? 'follow_request' : 'follow',
      entityId: followId,
      title:
        status === 'pending'
          ? `@${follower.username} requested to follow you`
          : `@${follower.username} started following you`,
      body: follower.vynexNumber,
    });

    return status;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `follows/${followId}`);
  }
}

export async function unfollowUser(follower: PublicProfile, target: PublicProfile, wasAccepted: boolean): Promise<void> {
  const followId = `${follower.uid}_${target.uid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'follows', followId));
    if (wasAccepted) {
      batch.update(doc(db, 'users', target.uid), {
        followersCount: Math.max(0, (target.followersCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', follower.uid), {
        followingCount: Math.max(0, (follower.followingCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `follows/${followId}`);
  }
}

export async function respondToFollowRequest(
  follow: FollowRecord,
  accept: boolean,
  targetUser: PublicProfile,
  followerUser: PublicProfile
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'follows', follow.id);
    if (accept) {
      batch.update(ref, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', targetUser.uid), {
        followersCount: (targetUser.followersCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', followerUser.uid), {
        followingCount: (followerUser.followingCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(ref);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `follows/${follow.id}`);
  }
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', blockerId, 'blockedUsers', blockedId), {
      blockerId,
      blockedId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${blockerId}/blockedUsers/${blockedId}`);
  }
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', blockerId, 'blockedUsers', blockedId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${blockerId}/blockedUsers/${blockedId}`);
  }
}

export async function createStory(params: {
  author: PublicProfile;
  type: StoryType;
  mediaUrl?: string;
  textContent?: string;
  bgColor?: string;
  privacy: StoryPrivacy;
  allowedUserIds?: string[];
}): Promise<string> {
  const storyId = randomId('st');
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  try {
    await setDoc(doc(db, 'stories', storyId), {
      id: storyId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatar: params.author.avatarUrl || '',
      type: params.type,
      mediaUrl: params.mediaUrl || '',
      textContent: (params.textContent || '').trim().slice(0, 500),
      bgColor: params.bgColor || '#1e1b4b',
      privacy: params.privacy,
      allowedUserIds: (params.allowedUserIds || []).slice(0, 20),
      viewsCount: 0,
      expiresAt,
      createdAt: serverTimestamp(),
    });
    return storyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stories/${storyId}`);
  }
}

export async function recordStoryView(
  story: StoryItem,
  viewer: PublicProfile,
  reaction = ''
): Promise<void> {
  const viewRef = doc(db, 'stories', story.id, 'views', viewer.uid);
  try {
    const existingView = await getDoc(viewRef);
    if (!existingView.exists()) {
      const batch = writeBatch(db);
      batch.set(viewRef, {
        storyId: story.id,
        viewerId: viewer.uid,
        viewerUsername: viewer.username,
        viewerAvatar: viewer.avatarUrl || '',
        reaction,
        viewedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'stories', story.id), {
        viewsCount: (story.viewsCount || 0) + 1,
      });
      await batch.commit();
    } else if (reaction) {
      await updateDoc(viewRef, {
        reaction,
        viewedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stories/${story.id}/views/${viewer.uid}`);
  }
}

export async function fetchStoryViews(storyId: string): Promise<StoryViewItem[]> {
  try {
    const snap = await getDocs(collection(db, 'stories', storyId, 'views'));
    return snap.docs.map((d) => d.data() as StoryViewItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stories/${storyId}/views`);
  }
}

export async function deleteStory(storyId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stories/${storyId}`);
  }
}

export async function getOrCreateDirectConversation(
  me: PublicProfile,
  other: PublicProfile
): Promise<ConversationItem> {
  const sorted = [me.uid, other.uid].sort();
  const deterministicId = `dm_${sorted[0]}_${sorted[1]}`.slice(0, 120);
  const convRef = doc(db, 'conversations', deterministicId);
  try {
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      return snap.data() as ConversationItem;
    }
  } catch {
    // Doc doesn't exist yet (get rule checks existing() which throws if missing — fall through to create!)
  }
  try {
    const data = {
      id: deterministicId,
      isGroup: false,
      name: '',
      avatarUrl: '',
      createdBy: me.uid,
      participantIds: sorted,
      adminIds: [me.uid],
      lastMessageText: '',
      lastMessageType: 'text',
      lastMessageSenderId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(convRef, data);
    const created = await getDoc(convRef);
    return created.data() as ConversationItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${deterministicId}`);
  }
}

export async function createGroupConversation(
  me: PublicProfile,
  name: string,
  memberIds: string[],
  avatarUrl = ''
): Promise<ConversationItem> {
  const convId = randomId('grp');
  const uniqueMembers = Array.from(new Set([me.uid, ...memberIds])).slice(0, 20);
  if (uniqueMembers.length < 2) {
    throw new Error('Select at least one other member for a group chat.');
  }
  try {
    const convRef = doc(db, 'conversations', convId);
    await setDoc(convRef, {
      id: convId,
      isGroup: true,
      name: name.trim().slice(0, 80) || 'New VYNEX Group',
      avatarUrl: avatarUrl.slice(0, 500),
      createdBy: me.uid,
      participantIds: uniqueMembers,
      adminIds: [me.uid],
      lastMessageText: `${me.displayName} created the group`,
      lastMessageType: 'text',
      lastMessageSenderId: me.uid,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const uid of uniqueMembers) {
      if (uid !== me.uid) {
        await createNotification({
          userId: uid,
          actor: me,
          type: 'group_invite',
          entityId: convId,
          title: `@${me.username} added you to ${name.trim()}`,
          body: '',
        });
      }
    }

    const snap = await getDoc(convRef);
    return snap.data() as ConversationItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
  }
}

export async function sendMessage(params: {
  conversation: ConversationItem;
  sender: PublicProfile;
  type: MessageType;
  content: string;
  mediaUrl?: string;
  fileName?: string;
  replyToId?: string;
  replyToPreview?: string;
  forwardedFrom?: string;
}): Promise<string> {
  const msgId = randomId('msg');
  try {
    const batch = writeBatch(db);
    const msgRef = doc(db, 'conversations', params.conversation.id, 'messages', msgId);
    batch.set(msgRef, {
      id: msgId,
      conversationId: params.conversation.id,
      senderId: params.sender.uid,
      senderUsername: params.sender.username,
      senderAvatar: params.sender.avatarUrl || '',
      type: params.type,
      content: params.content.slice(0, 4000),
      mediaUrl: params.mediaUrl || '',
      fileName: params.fileName || '',
      replyToId: params.replyToId || '',
      replyToPreview: (params.replyToPreview || '').slice(0, 200),
      forwardedFrom: params.forwardedFrom || '',
      reactions: {},
      readByIds: [params.sender.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const preview =
      params.type === 'text' || params.type === 'story_reply'
        ? params.content.slice(0, 120)
        : `[${params.type}]`;

    batch.update(doc(db, 'conversations', params.conversation.id), {
      lastMessageText: preview,
      lastMessageType: params.type,
      lastMessageSenderId: params.sender.uid,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    for (const peerId of params.conversation.participantIds) {
      if (peerId !== params.sender.uid) {
        await createNotification({
          userId: peerId,
          actor: params.sender,
          type: 'message',
          entityId: params.conversation.id,
          title: `@${params.sender.username} sent a message`,
          body: preview,
        });
      }
    }
    return msgId;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `conversations/${params.conversation.id}/messages/${msgId}`
    );
  }
}

export async function reactToMessage(
  conversationId: string,
  message: MessageItem,
  userId: string,
  emoji: string
): Promise<void> {
  try {
    const nextReactions = { ...(message.reactions || {}) };
    if (nextReactions[userId] === emoji) {
      delete nextReactions[userId];
    } else {
      nextReactions[userId] = emoji;
    }
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', message.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${message.id}`
    );
  }
}

export async function markMessagesRead(
  conversationId: string,
  messages: MessageItem[],
  userId: string
): Promise<void> {
  const unread = messages.filter((m) => m.senderId !== userId && !m.readByIds.includes(userId));
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const m of unread.slice(0, 25)) {
      batch.update(doc(db, 'conversations', conversationId, 'messages', m.id), {
        readByIds: Array.from(new Set([...m.readByIds, userId])).slice(0, 20),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages`);
  }
}

export async function deleteChatMessage(conversationId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'conversations', conversationId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${conversationId}/messages/${messageId}`);
  }
}

export async function updateGroupSettings(
  conversationId: string,
  updates: { name?: string; participantIds?: string[]; adminIds?: string[]; avatarUrl?: string }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function createCallRecord(params: {
  caller: PublicProfile;
  callee: PublicProfile;
  type: CallType;
  offerSdp: string;
}): Promise<string> {
  const callId = randomId('call');
  try {
    await setDoc(doc(db, 'calls', callId), {
      id: callId,
      callerId: params.caller.uid,
      calleeId: params.callee.uid,
      callerName: params.caller.displayName,
      callerAvatar: params.caller.avatarUrl || '',
      calleeName: params.callee.displayName,
      calleeAvatar: params.callee.avatarUrl || '',
      type: params.type,
      status: 'ringing',
      offerSdp: params.offerSdp,
      answerSdp: '',
      durationSeconds: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      userId: params.callee.uid,
      actor: params.caller,
      type: 'incoming_call',
      entityId: callId,
      title: `Incoming ${params.type} call from ${params.caller.displayName}`,
      body: params.caller.vynexNumber,
    });

    return callId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
  }
}

export async function addIceCandidate(
  callId: string,
  senderId: string,
  candidate: RTCIceCandidateInit
): Promise<void> {
  const candId = randomId('ice');
  try {
    await setDoc(doc(db, 'calls', callId, 'candidates', candId), {
      id: candId,
      callId,
      senderId,
      candidateJson: JSON.stringify(candidate),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${callId}/candidates/${candId}`);
  }
}

export async function updateCallState(
  callId: string,
  updates: { status?: CallRecordStatus; answerSdp?: string; durationSeconds?: number }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`);
  }
}

type CallRecordStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'rejected';

export async function createNotification(params: {
  userId: string;
  actor: PublicProfile;
  type: NotificationItem['type'];
  entityId?: string;
  title: string;
  body?: string;
}): Promise<void> {
  const id = randomId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: params.userId,
      actorId: params.actor.uid,
      actorUsername: params.actor.username,
      actorAvatar: params.actor.avatarUrl || '',
      type: params.type,
      entityId: params.entityId || '',
      title: params.title.slice(0, 120),
      body: (params.body || '').slice(0, 300),
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification error
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of ids.slice(0, 50)) {
      batch.update(doc(db, 'notifications', id), {
        isRead: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

export async function submitReport(params: {
  reporterId: string;
  targetType: 'user' | 'post' | 'comment' | 'pulse' | 'topic_message';
  targetId: string;
  reason: string;
}): Promise<void> {
  const id = randomId('rep');
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.trim().slice(0, 500),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

// Admin operations (enforced server-side by firestore.rules isAdmin())
export async function adminListAll<T>(colName: string, ...constraints: QueryConstraint[]): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, colName), ...constraints));
    return snap.docs.map((d) => d.data() as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

export async function adminToggleUserSuspension(userId: string, suspend: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      isSuspended: suspend,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function adminDeletePost(postId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
  }
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: ReportItem['status']
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}

// =========================================================================
// TWITTER-STYLE SOCIAL STREAM (PULSES) & PUBLIC TOPIC CHAT CHANNELS
// =========================================================================

export function extractHashtagsFromText(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+)/g) || [];
  const unique = new Set<string>();
  for (const raw of matches) {
    const clean = raw.slice(1).toLowerCase().trim();
    if (clean) unique.add(clean);
    if (unique.size >= 10) break;
  }
  return Array.from(unique);
}

export async function createPulse(params: {
  author: PublicProfile;
  text: string;
  mediaUrl?: string;
  extraHashtags?: string[];
  quoteOf?: PulseItem;
}): Promise<string> {
  const pulseId = randomId('pls');
  const trimmedText = params.text.trim().slice(0, 500);
  const extracted = extractHashtagsFromText(trimmedText);
  const combinedTags = Array.from(
    new Set([
      ...extracted,
      ...(params.extraHashtags || []).map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean),
    ])
  ).slice(0, 10);

  const isQuote = Boolean(params.quoteOf);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'pulses', pulseId), {
      id: pulseId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatar: params.author.avatarUrl || '',
      authorIsPrivate: params.author.isPrivate,
      text: trimmedText,
      mediaUrl: (params.mediaUrl || '').slice(0, 1000),
      hashtags: combinedTags,
      repostType: isQuote ? 'quote' : 'none',
      ...(params.quoteOf
        ? {
            repostOfId: params.quoteOf.id,
            repostAuthorUsername: params.quoteOf.authorUsername,
            repostAuthorDisplayName: params.quoteOf.authorDisplayName,
            repostText: (params.quoteOf.text || '').slice(0, 500),
            repostMediaUrl: (params.quoteOf.mediaUrl || '').slice(0, 1000),
          }
        : {}),
      likesCount: 0,
      repliesCount: 0,
      repostsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.quoteOf) {
      batch.update(doc(db, 'pulses', params.quoteOf.id), {
        repostsCount: (params.quoteOf.repostsCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (params.quoteOf && params.quoteOf.authorId !== params.author.uid) {
      await createNotification({
        userId: params.quoteOf.authorId,
        actor: params.author,
        type: 'pulse_repost',
        entityId: pulseId,
        title: `@${params.author.username} quoted your post`,
        body: trimmedText.slice(0, 140),
      });
    }

    return pulseId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pulses/${pulseId}`);
  }
}

export async function toggleSimpleRepost(
  original: PulseItem,
  actor: PublicProfile,
  existingRepost?: PulseItem
): Promise<boolean> {
  const rootId =
    original.repostType === 'repost' && original.repostOfId ? original.repostOfId : original.id;
  const rootAuthorUsername =
    original.repostType === 'repost' && original.repostAuthorUsername
      ? original.repostAuthorUsername
      : original.authorUsername;
  const rootAuthorDisplayName =
    original.repostType === 'repost' && original.repostAuthorDisplayName
      ? original.repostAuthorDisplayName
      : original.authorDisplayName;
  const rootText =
    original.repostType === 'repost' ? original.repostText || '' : original.text || '';
  const rootMedia =
    original.repostType === 'repost' ? original.repostMediaUrl || '' : original.mediaUrl || '';

  try {
    let currentRootReposts = original.repostsCount || 0;
    if (rootId !== original.id) {
      const rootSnap = await getDoc(doc(db, 'pulses', rootId));
      if (rootSnap.exists()) {
        currentRootReposts = (rootSnap.data() as PulseItem).repostsCount || 0;
      }
    }

    const batch = writeBatch(db);
    if (existingRepost) {
      batch.delete(doc(db, 'pulses', existingRepost.id));
      batch.update(doc(db, 'pulses', rootId), {
        repostsCount: Math.max(0, currentRootReposts - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    }

    const repostId = randomId('rps');
    batch.set(doc(db, 'pulses', repostId), {
      id: repostId,
      authorId: actor.uid,
      authorUsername: actor.username,
      authorDisplayName: actor.displayName,
      authorAvatar: actor.avatarUrl || '',
      authorIsPrivate: actor.isPrivate,
      text: '',
      mediaUrl: '',
      hashtags: (original.hashtags || []).slice(0, 10),
      repostType: 'repost',
      repostOfId: rootId,
      repostAuthorUsername: rootAuthorUsername,
      repostAuthorDisplayName: rootAuthorDisplayName,
      repostText: rootText.slice(0, 500),
      repostMediaUrl: rootMedia.slice(0, 1000),
      likesCount: 0,
      repliesCount: 0,
      repostsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'pulses', rootId), {
      repostsCount: currentRootReposts + 1,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    if (original.authorId !== actor.uid) {
      await createNotification({
        userId: original.authorId,
        actor,
        type: 'pulse_repost',
        entityId: rootId,
        title: `@${actor.username} reposted your update`,
        body: rootText.slice(0, 120),
      });
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pulses/${rootId}`);
  }
}

export async function deletePulse(pulseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pulses', pulseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pulses/${pulseId}`);
  }
}

export async function togglePulseLike(
  pulse: PulseItem,
  actor: PublicProfile,
  currentlyLiked: boolean
): Promise<boolean> {
  const likeRef = doc(db, 'pulses', pulse.id, 'likes', actor.uid);
  const pulseRef = doc(db, 'pulses', pulse.id);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(pulseRef, {
        likesCount: Math.max(0, (pulse.likesCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: actor.uid,
        pulseId: pulse.id,
        createdAt: serverTimestamp(),
      });
      batch.update(pulseRef, {
        likesCount: (pulse.likesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (!currentlyLiked && pulse.authorId !== actor.uid) {
      await createNotification({
        userId: pulse.authorId,
        actor,
        type: 'pulse_like',
        entityId: pulse.id,
        title: `@${actor.username} liked your post`,
        body: (pulse.text || pulse.repostText || '').slice(0, 120),
      });
    }
    return !currentlyLiked;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pulses/${pulse.id}/likes/${actor.uid}`);
  }
}

export async function addPulseReply(params: {
  pulse: PulseItem;
  author: PublicProfile;
  content: string;
  parentReplyId?: string;
}): Promise<void> {
  const replyId = randomId('prp');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'pulses', params.pulse.id, 'replies', replyId), {
      id: replyId,
      pulseId: params.pulse.id,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatar: params.author.avatarUrl || '',
      parentReplyId: params.parentReplyId || '',
      content: params.content.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'pulses', params.pulse.id), {
      repliesCount: (params.pulse.repliesCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (params.pulse.authorId !== params.author.uid) {
      await createNotification({
        userId: params.pulse.authorId,
        actor: params.author,
        type: 'pulse_reply',
        entityId: params.pulse.id,
        title: `@${params.author.username} replied to you`,
        body: params.content.slice(0, 140),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pulses/${params.pulse.id}/replies/${replyId}`);
  }
}

export async function deletePulseReply(pulse: PulseItem, replyId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'pulses', pulse.id, 'replies', replyId));
    batch.update(doc(db, 'pulses', pulse.id), {
      repliesCount: Math.max(0, (pulse.repliesCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pulses/${pulse.id}/replies/${replyId}`);
  }
}

export async function fetchPulseReplies(pulseId: string): Promise<PulseReplyItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'pulses', pulseId, 'replies'), where('pulseId', '==', pulseId), limit(100))
    );
    return snap.docs
      .map((d) => d.data() as PulseReplyItem)
      .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `pulses/${pulseId}/replies`);
  }
}

const STARTER_TOPIC_CHANNELS: Array<{
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
}> = [
  {
    id: 'ch_genel_sohbet',
    slug: 'genel-sohbet',
    title: 'Genel Sohbet',
    description: 'Toplulukla tanışma, günlük konular ve serbest sohbet odası.',
    category: 'Genel',
  },
  {
    id: 'ch_teknoloji',
    slug: 'teknoloji',
    title: 'Teknoloji & Yazılım',
    description: 'Yapay zeka, uygulamalar, donanım ve geliştirme sohbetleri.',
    category: 'Teknoloji',
  },
  {
    id: 'ch_gundem',
    slug: 'gundem',
    title: 'Gündem & Kültür',
    description: 'Günün öne çıkan başlıkları, fikir paylaşımları ve tartışmalar.',
    category: 'Gündem',
  },
  {
    id: 'ch_muzik',
    slug: 'muzik-sanat',
    title: 'Müzik & Sanat',
    description: 'Şarkı önerileri, albümler, film ve tasarım sohbetleri.',
    category: 'Kültür',
  },
  {
    id: 'ch_oyun',
    slug: 'oyun-dunyasi',
    title: 'Oyun Dünyası',
    description: 'Oyun tavsiyeleri, e-spor ve takım arkadaşları bulma kanalı.',
    category: 'Oyun',
  },
];

export async function ensureStarterTopicChannels(actor: PublicProfile): Promise<void> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'topicChannels'), where('isPublic', '==', true), limit(1))
    );
    if (!existingSnap.empty) return;

    const batch = writeBatch(db);
    for (const ch of STARTER_TOPIC_CHANNELS) {
      batch.set(doc(db, 'topicChannels', ch.id), {
        id: ch.id,
        slug: ch.slug,
        title: ch.title,
        description: ch.description,
        category: ch.category,
        isPublic: true,
        createdBy: actor.uid,
        createdByUsername: actor.username,
        messagesCount: 0,
        lastMessageText: '',
        lastMessageUsername: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch {
    // Starter channels may already be seeded concurrently by another user
  }
}

function toTopicSlug(rawTitle: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
  };
  const ascii = rawTitle
    .trim()
    .toLowerCase()
    .replace(/[çğıİöşü]/g, (c) => map[c] || c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  return ascii.length >= 2 ? ascii : `oda-${Date.now().toString(36)}`;
}

export async function createTopicChannel(params: {
  creator: PublicProfile;
  title: string;
  description: string;
  category: string;
}): Promise<TopicChannelItem> {
  const channelId = randomId('ch');
  const slug = toTopicSlug(params.title);
  try {
    const ref = doc(db, 'topicChannels', channelId);
    await setDoc(ref, {
      id: channelId,
      slug,
      title: params.title.trim().slice(0, 60),
      description: params.description.trim().slice(0, 240),
      category: params.category.trim().slice(0, 32) || 'Genel',
      isPublic: true,
      createdBy: params.creator.uid,
      createdByUsername: params.creator.username,
      messagesCount: 0,
      lastMessageText: '',
      lastMessageUsername: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    return snap.data() as TopicChannelItem;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `topicChannels/${channelId}`);
  }
}

export async function sendTopicMessage(params: {
  channel: TopicChannelItem;
  sender: PublicProfile;
  content: string;
  mediaUrl?: string;
  replyTo?: TopicMessageItem | null;
}): Promise<void> {
  const msgId = randomId('tmsg');
  const cleanContent = params.content.trim().slice(0, 1500);
  if (!cleanContent && !params.mediaUrl) return;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'topicChannels', params.channel.id, 'messages', msgId), {
      id: msgId,
      channelId: params.channel.id,
      senderId: params.sender.uid,
      senderUsername: params.sender.username,
      senderDisplayName: params.sender.displayName,
      senderAvatar: params.sender.avatarUrl || '',
      content: cleanContent,
      mediaUrl: (params.mediaUrl || '').slice(0, 1000),
      replyToId: params.replyTo?.id || '',
      replyToPreview: params.replyTo
        ? `@${params.replyTo.senderUsername}: ${(params.replyTo.content || '[Photo]').slice(0, 120)}`
        : '',
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'topicChannels', params.channel.id), {
      messagesCount: (params.channel.messagesCount || 0) + 1,
      lastMessageText: (cleanContent || '[Photo]').slice(0, 200),
      lastMessageUsername: params.sender.username,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `topicChannels/${params.channel.id}/messages/${msgId}`
    );
  }
}

export async function deleteTopicMessage(channelId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'topicChannels', channelId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `topicChannels/${channelId}/messages/${messageId}`
    );
  }
}
