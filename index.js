// YTPremium: must run before anything loads the saved settings.
import './lib/clean-start'

// Headless launches evaluate this entry without mounting the router.
import './lib/i18n'
import './lib/feed-notifications'

// Router registration must follow background task definitions.
import 'expo-router/entry'
