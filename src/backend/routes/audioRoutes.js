const express = require('express');
const path = require('path');
const fs = require('fs').promises;
const router = express.Router();

// Serve static audio files if they exist (for previously downloaded files)
router.get('/:filename', async (req, res) => {
  try {
    const filename = decodeURIComponent(req.params.filename);
    const filePath = path.join(__dirname, '../../../database/downloads', filename);
    
    // Check if file exists
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({ error: 'Audio file not found' });
    }
    
    res.sendFile(filePath);
  } catch (error) {
    console.error('Error serving audio file:', error);
    res.status(500).json({ error: 'Failed to serve audio file' });
  }
});

module.exports = router;