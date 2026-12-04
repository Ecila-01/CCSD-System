const express = require('express');
const router = express.Router();
const AboutContent = require('../models/AboutContent');
const { requireAuth, requireRole } = require('../middleware/auth');

// @route GET /api/about  (PUBLIC — anyone can view the About page)
router.get('/', async (req, res) => {
  try {
    let aboutData = await AboutContent.findOne();
    if (!aboutData) {
      aboutData = await AboutContent.create({
        missionStatement: "Mission coming soon...",
        objectives: [],
        teamMembers: []
      });
    }
    res.status(200).json(aboutData);
  } catch (error) {
    res.status(500).json({ message: "Server error while fetching About content" });
  }
});

// @route PUT /api/about  (admin only)
router.put('/', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    // Whitelist the editable fields (prevents arbitrary key injection).
    const editable = ['email','phone','location','heroImage','heroDescriptionParagraphs','missionStatement','objectives','teamMembers'];
    const updateData = Object.fromEntries(editable.filter(key=>Object.hasOwn(req.body,key)).map(key=>[key,req.body[key]]));
    if(!Object.keys(updateData).length) return res.status(400).json({message:'No editable About content was provided.'});
    for(const [key,value] of Object.entries(updateData)) {
      const list=['heroDescriptionParagraphs','objectives','teamMembers'].includes(key);
      if(list ? (!Array.isArray(value) || (key!=='teamMembers' && value.some(item=>typeof item!=='string'))) : typeof value!=='string') return res.status(400).json({message:`Invalid About content: ${key}.`});
    }
    updateData.lastUpdatedBy=String(req.user.id);

    const updatedAbout = await AboutContent.findOneAndUpdate(
      {},
      { $set: updateData },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({ message: "About page updated successfully", data: updatedAbout });
  } catch (error) {
    res.status(error.name==='ValidationError' || error.name==='CastError' ? 400 : 500).json({ message: 'Could not save About content. Check the fields and try again.' });
  }
});

module.exports = router;
