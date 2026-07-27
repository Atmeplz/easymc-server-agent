// Curated emoji choices for the user avatar.
export const AVATAR_EMOJIS = [
  '🦊', '🐼', '🐸', '🐯', '🦁', '🐨',
  '🐙', '🦄', '🐝', '🦉', '🐳', '🦖',
  '🐧', '🐢', '🦜', '😺', '🤖', '👽',
  '🎃', '🍄', '🌵', '🍉', '🚀', '⚡',
  '🔥', '🌈', '🧊', '🎮', '🎧', '🛡️',
];

// Pick a random avatar emoji, optionally excluding one (e.g. the current pick).
export function randomAvatarEmoji(exclude) {
  const pool = exclude ? AVATAR_EMOJIS.filter(e => e !== exclude) : AVATAR_EMOJIS;
  return pool[Math.floor(Math.random() * pool.length)];
}
