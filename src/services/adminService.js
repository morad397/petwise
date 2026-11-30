// adminService.js
// Admin-only API calls: dashboard numbers, reported posts, activity log.

import { apiRequest } from './api';

export const getAdminStats = () => apiRequest('/admin/stats');
export const getReportedPosts = () => apiRequest('/admin/reports');
export const dismissReports = (postId) => apiRequest(`/admin/reports/${postId}`, { method: 'DELETE' });
export const getActivityLog = () => apiRequest('/admin/activity');

// Application settings: the public part is read by the login / sign-up pages (no login needed)
export const getPublicSettings = () => apiRequest('/system/settings', { auth: false });
export const getSystemSettings = () => apiRequest('/admin/settings');
export const saveSystemSettings = (settings) => apiRequest('/admin/settings', { method: 'PUT', body: settings });
