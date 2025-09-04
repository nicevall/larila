const express = require('express');
const router = express.Router();
const { updateUserLocation } = require('../controllers/location.Controller');

// POST /api/location/update
router.post('/update', updateUserLocation);

// POST /api/location/actualizar (alias para compatibilidad)
router.post('/actualizar', updateUserLocation);

module.exports = router;
