export const CLIENT_ID = '6f30d77cdebe44f79912dc13aa2ddb8e'; // öffentlich, kein Secret
export const OWN = 'pk.client';
/** Eigene Client-ID aus der Einrichtung (js/einrichten.js), sonst die eingebaute */
export const clientId = () => localStorage.getItem(OWN) || CLIENT_ID;
export const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
/** Öffentlicher App-Key für den Abgleich über Dropbox (js/wolke.js), kein Secret. Leer: jeder trägt seinen eigenen ein */
export const DROPBOX = '';
export const CRATE_PREFIX = '📦 ', SMART_PREFIX = '✨ ';
export const SCOPES = [
  'user-top-read', 'user-library-read', 'user-library-modify', 'user-follow-read', 'user-follow-modify',
  'playlist-read-private', 'playlist-read-collaborative', 'playlist-modify-private', 'playlist-modify-public',
  'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing', 'user-read-recently-played',
  'streaming', 'user-read-email', 'user-read-private', // vom Web Playback SDK verlangt
].join(' ');
export const IS_APP = !!window.webkit?.messageHandlers?.pk; // Mac-App (native/main.swift)
export const FAV_ARTISTS = '⭐ Lieblingskünstler', FAV_ALBUMS = '⭐ Lieblingsalben', FAV_TRACKS = '⭐ Lieblingstitel', RATINGS = '⭐ Bewertungen', LABELS = '⭐ Labels';
/** Merklisten ohne Titel, der Inhalt steht in der Beschreibung (js/merk.js) */
export const NOTES = { leute: '⭐ Leute', alarm: '⭐ Preisalarm', verlauf: '⭐ Verlauf', termine: '⭐ Termine', sender: '⭐ Radio', stand: '⭐ Stand' };
export const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
