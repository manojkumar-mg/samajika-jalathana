const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { body, validationResult } = require('express-validator');
const getDb = require('./database');
const { authenticateToken } = require('./middleware');

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  const db = await getDb();
  const posts = db.getAll(`
    SELECT posts.id, posts.content, posts.created_at,
           users.username,
           (SELECT COUNT(*) FROM likes WHERE post_id = posts.id) as like_count,
           (SELECT COUNT(*) FROM likes WHERE post_id = posts.id AND user_id = ?) as liked_by_me
    FROM posts JOIN users ON posts.user_id = users.id
    ORDER BY posts.created_at DESC LIMIT 50
  `, [req.user.id]);
  res.json(posts);
});

router.post('/', authenticateToken, [
  body('content').trim().isLength({ min: 1, max: 500 }).escape()
    .withMessage('Post must be 1-500 characters'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const db = await getDb();
  const { content } = req.body;
  const id = uuidv4();
  db.execute('INSERT INTO posts (id, user_id, content) VALUES (?, ?, ?)', [id, req.user.id, content]);
  res.json({ message: 'Post created!', id });
});

router.delete('/:id', authenticateToken, async (req, res) => {
  const db = await getDb();
  const post = db.getOne('SELECT * FROM posts WHERE id = ?', [req.params.id]);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.user_id !== req.user.id) return res.status(403).json({ error: 'Not your post' });
  db.execute('DELETE FROM posts WHERE id = ?', [req.params.id]);
  db.execute('DELETE FROM likes WHERE post_id = ?', [req.params.id]);
  res.json({ message: 'Post deleted' });
});

router.post('/:id/like', authenticateToken, async (req, res) => {
  const db = await getDb();
  const existing = db.getOne('SELECT * FROM likes WHERE user_id = ? AND post_id = ?', [req.user.id, req.params.id]);
  if (existing) {
    db.execute('DELETE FROM likes WHERE user_id = ? AND post_id = ?', [req.user.id, req.params.id]);
    res.json({ liked: false });
  } else {
    db.execute('INSERT INTO likes (user_id, post_id) VALUES (?, ?)', [req.user.id, req.params.id]);
    res.json({ liked: true });
  }
});

module.exports = router;