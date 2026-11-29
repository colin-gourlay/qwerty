export interface Presenter {
  id: string
  name: string
  bio: string
  image: string
  role?: string
  social?: {
    twitter?: string
    instagram?: string
    facebook?: string
    email?: string
  }
  fullBio?: string
  yearsExperience?: number
  favoriteGenres?: string[]
  funFacts?: string[]
  joinedDate?: string
}

export interface Show {
  id: string
  name: string
  description: string
  presenters: string[]
  genre: string
  image: string
  color?: string
  fullDescription?: string
  schedule?: string
  broadcastSummary?: string
  strapline?: string
  featured?: boolean
  features?: string[]
  highlights?: string[]
  contact?: {
    phone?: string
    email?: string
    social?: string
  }
}

export interface NowPlayingTrack {
  artist: string | null
  title: string
}

export interface ScheduleSlot {
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
  startTime: string
  endTime: string
  showId: string
}

export interface NewsArticle {
  id: string
  title: string
  excerpt: string
  content: string
  author: string
  date: string
  image: string
  category?: string
}

export interface ListenAgainEpisode {
  id: string
  showId: string
  title: string
  date: string
  duration: string
  audioUrl: string
  description?: string
}

export interface StationConfig {
  name: string
  tagline: string
  description: string
  broadcastLabel: string
  coverageArea: string
  streamUrl: string
  phone: string
  whatsapp: string
  email: string
  address: {
    street: string
    city: string
    postcode: string
  }
  social: {
    x?: string
    twitter?: string
    facebook?: string
    instagram?: string
    tiktok?: string
    linkedin?: string
    pinterest?: string
    youtube?: string
    threads?: string
    bluesky?: string
    mastodon?: string
  }
  frequency?: {
    fm: string
    online: string
  }
  apps?: {
    ios?: string
    android?: string
  }
  tunein?: string
  radioGarden?: string
  // Optional live "now playing" track feed for the persistent player. Left
  // undefined until a trustworthy, browser-reachable (HTTPS + CORS) endpoint is
  // confirmed — see docs/now-playing-metadata.md. When unset, the player shows
  // the programme name and a neutral "Live radio" indicator and makes no
  // network requests for metadata.
  nowPlaying?: {
    url: string
  }
}

export interface GigEvent {
  id: string
  title: string
  date: string
  venue: string
  city: string
  ticketUrl?: string
}
