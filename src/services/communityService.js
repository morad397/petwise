// communityService.js
// Community feature: posts, comments, likes, stories, groups and follows come from the API (MongoDB).
// Only "hidden posts" (a personal preference) are kept in this browser.

import { apiRequest } from './api';

const DB_KEYS = {
  HIDDEN: 'petwise-community-hidden'
};

const readDB = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
};

const writeDB = (key, data) => {
  localStorage.setItem(key, JSON.stringify(data));
};

// --- Posts, comments, likes, saved posts, reports (API) ---
// Posts: { id, authorId, authorName, content, mediaUrl, mediaType, petName, hashtags,
//          likeCount, likedByMe, bookmarkedByMe, commentCount, createdAt }
export const getPosts = ({ hashtag, saved, following } = {}) => {
  const params = new URLSearchParams();
  if (hashtag) params.set('hashtag', hashtag);
  if (saved) params.set('saved', 'true');
  if (following) params.set('following', 'true');
  const query = params.toString();
  return apiRequest(`/posts${query ? `?${query}` : ''}`);
};

export const createPost = (data) => apiRequest('/posts', { method: 'POST', body: data });
export const updatePost = (postId, content) => apiRequest(`/posts/${postId}`, { method: 'PUT', body: { content } });
export const deletePost = (postId) => apiRequest(`/posts/${postId}`, { method: 'DELETE' });

// returns { liked, likeCount }
export const toggleLike = (postId) => apiRequest(`/posts/${postId}/like`, { method: 'POST' });
// returns { bookmarked }
export const toggleBookmark = (postId) => apiRequest(`/posts/${postId}/bookmark`, { method: 'POST' });
export const reportPost = (postId, reason) =>
  apiRequest(`/posts/${postId}/report`, { method: 'POST', body: { reason } });

export const getCommentsByPostId = (postId) => apiRequest(`/posts/${postId}/comments`);
export const createComment = (postId, content) =>
  apiRequest(`/posts/${postId}/comments`, { method: 'POST', body: { content } });
export const deleteComment = (commentId) => apiRequest(`/comments/${commentId}`, { method: 'DELETE' });

// --- Stories (24 hours), groups, following (API) ---
export const getStories = () => apiRequest('/stories');
export const createStory = ({ mediaUrl, mediaType, caption }) =>
  apiRequest('/stories', { method: 'POST', body: { mediaUrl, mediaType: mediaType || 'image', caption: caption || null } });
export const markStoryViewed = (storyId) => apiRequest(`/stories/${storyId}/view`, { method: 'POST' });
export const deleteStory = (storyId) => apiRequest(`/stories/${storyId}`, { method: 'DELETE' });

export const getGroups = () => apiRequest('/groups');
export const joinGroup = (groupId) => apiRequest(`/groups/${groupId}/join`, { method: 'POST' });
export const leaveGroup = (groupId) => apiRequest(`/groups/${groupId}/leave`, { method: 'POST' });

export const getSuggestedFriends = () => apiRequest('/community/suggested-friends');
export const getFollowing = () => apiRequest('/community/following');
export const followUser = (userId) => apiRequest(`/users/${userId}/follow`, { method: 'POST' });
export const unfollowUser = (userId) => apiRequest(`/users/${userId}/follow`, { method: 'DELETE' });

// Hidden posts are a personal preference and stay in this browser.

// --- Hiding & Reporting ---
export const hidePost = (postId, userId) => {
  const hidden = readDB(DB_KEYS.HIDDEN);
  if (!hidden.some(h => h.postId === postId && h.userId === userId)) {
    hidden.push({ postId, userId, createdAt: new Date().toISOString() });
    writeDB(DB_KEYS.HIDDEN, hidden);
  }
};

export const getHiddenPosts = (userId) => {
  return readDB(DB_KEYS.HIDDEN).filter(h => h.userId === userId).map(h => h.postId);
};
