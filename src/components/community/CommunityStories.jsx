import { useState, useEffect } from 'react';
import { Plus, X, Trash2 } from 'lucide-react';
import { getStories, createStory, markStoryViewed, deleteStory } from '../../services/communityService';
import UserAvatar from '../UserAvatar';

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Stories disappear 24 hours after they are posted (handled by the server)
export default function CommunityStories({ currentUser }) {
  const [stories, setStories] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [storyFile, setStoryFile] = useState(null);
  const [caption, setCaption] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [active, setActive] = useState(null); // the story being viewed

  const load = () => getStories().then(setStories).catch(() => setStories([]));

  useEffect(() => {
    load();
  }, []);

  const handleAddStory = async (e) => {
    e.preventDefault();
    if (!storyFile) return;
    if (storyFile.size > 5 * 1024 * 1024) {
      alert('The file is too large (max 5 MB).');
      return;
    }
    setIsPosting(true);
    try {
      const mediaUrl = await fileToDataUrl(storyFile);
      await createStory({ mediaUrl, mediaType: storyFile.type.startsWith('video') ? 'video' : 'image', caption: caption.trim() });
      setIsModalOpen(false);
      setStoryFile(null);
      setCaption('');
      load();
    } catch (err) {
      alert(err.message || 'Failed to upload story.');
    } finally {
      setIsPosting(false);
    }
  };

  const openStory = (story) => {
    setActive(story);
    if (!story.viewedByMe) {
      markStoryViewed(story.id).then(load).catch(() => {});
    }
  };

  const removeStory = async (story) => {
    if (!window.confirm('Delete this story?')) return;
    try {
      await deleteStory(story.id);
      setActive(null);
      load();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="stories-container">
      <div className="story-item" onClick={() => setIsModalOpen(true)}>
        <div className="story-avatar-wrapper" style={{ background: 'transparent' }}>
          <div className="add-icon">
            <Plus size={24} />
          </div>
        </div>
        <span>Your Story</span>
      </div>

      {stories.map((story) => (
        <div key={story.id} className={`story-item ${story.viewedByMe ? 'viewed' : ''}`} onClick={() => openStory(story)}>
          <div className="story-avatar-wrapper">
            <UserAvatar user={{ fullName: story.authorName, avatar: story.authorAvatar }} size={58} />
          </div>
          <span>{story.userId === currentUser.id ? 'You' : story.authorName.split(' ')[0]}</span>
        </div>
      ))}

      {isModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ background: 'white', padding: '32px', borderRadius: '16px', maxWidth: '400px', width: '90%' }}>
            <h2>Create Story</h2>
            <form onSubmit={handleAddStory} style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px' }}>
              <input type="file" accept="image/*,video/*" onChange={(e) => setStoryFile(e.target.files[0])} required />
              <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} placeholder="Caption (optional)"
                style={{ padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0' }} />
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: 0 }}>Stories are visible to everyone for 24 hours.</p>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={isPosting}>{isPosting ? 'Posting…' : 'Post Story'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {active && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '12px' }}
          onClick={() => setActive(null)}>
          <button style={{ position: 'absolute', top: 20, right: 20, background: 'transparent', border: 'none', color: 'white', cursor: 'pointer' }}
            onClick={() => setActive(null)} aria-label="Close">
            <X size={32} />
          </button>
          <div style={{ maxWidth: '400px', width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'white', marginBottom: '8px' }}>
              <strong>{active.authorName}</strong>
              <small>{new Date(active.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
            </div>
            {active.mediaType === 'video' ? (
              <video src={active.mediaUrl} autoPlay controls style={{ width: '100%', borderRadius: '16px' }} />
            ) : (
              <img src={active.mediaUrl} alt="Story" style={{ width: '100%', borderRadius: '16px' }} />
            )}
            {active.caption && <p style={{ color: 'white', textAlign: 'center', marginTop: '8px' }}>{active.caption}</p>}
            {(active.userId === currentUser.id || currentUser.role === 'ADMIN') && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#cbd5e1', marginTop: '8px' }}>
                <small>Seen by {active.viewCount}</small>
                <button className="btn btn-ghost" style={{ color: '#fca5a5' }} onClick={() => removeStory(active)}><Trash2 size={16} /> Delete</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
