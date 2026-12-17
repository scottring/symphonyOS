import { describe, it, expect } from 'vitest';
import { WALL, PERSON_ACCENTS, personAccent } from './wallTheme';

describe('wallTheme', () => {
  it('tokens pair a light value with a warm-dark twin', () => {
    for (const token of [WALL.root, WALL.rail, WALL.card, WALL.cardInset, WALL.dinnerCard]) {
      expect(token).toContain('dark:');
    }
    for (const accent of PERSON_ACCENTS) {
      expect(accent).toContain('dark:');
    }
  });
  it('personAccent cycles through the 4 accents', () => {
    expect(personAccent(0)).toBe(PERSON_ACCENTS[0]);
    expect(personAccent(4)).toBe(PERSON_ACCENTS[0]);
    expect(personAccent(5)).toBe(PERSON_ACCENTS[1]);
  });
});
