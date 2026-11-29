import { describe, expect, it } from 'vitest';
import { classifyError, nicknameProblem } from './leaderboard';
import { ALLOW_SOURCE, ANYWHERE_SOURCE, isCleanNickname, readings, stretch, WHOLE_SOURCE } from './profanity';

const blocked = (name: string) => expect(isCleanNickname(name), name).toBe(false);
const allowed = (name: string) => expect(isCleanNickname(name), name).toBe(true);

describe('profanity filter', () => {
  it('blocks English and Malay swear words', () => {
    ['fuck', 'Shit', 'bitch', 'asshole', 'cunt', 'bastard', 'pukimak', 'Kimak', 'lancau', 'babi', 'Bangsat', 'sial'].forEach(blocked);
  });

  it('blocks them inside longer nicknames', () => {
    ['FuckFace', 'xXbitchXx', 'pukimak99', 'lancau_king', 'Big Dick', 'dirty slut', 'shit head'].forEach(blocked);
  });

  it('sees through leetspeak', () => {
    ['fvck', 'sh1t', 'b1tch', 'a55', 'd1ck', 'c0ck', 'b4b1', 'puk1mak', 'kim4k', '5lut', 'p0rn'].forEach(blocked);
  });

  it('sees through spacing, dots and dashes', () => {
    ['f u c k', 'f.u.c.k', 's-h-i-t', 'big d i c k', 'b a b i', 'k_i_m_a_k'].forEach(blocked);
  });

  it('sees through stretched letters', () => {
    ['fuuuuck', 'shiiiit', 'asssss', 'diiick', 'babiii'].forEach(blocked);
  });

  it('blocks plurals of whole words', () => {
    ['dicks', 'sluts', 'twats'].forEach(blocked);
  });

  it('allows normal names that contain a bad word by accident (Scunthorpe problem)', () => {
    [
      'Scunthorpe',
      'Cassandra',
      'Dickson',
      'Hancock',
      'Peacock',
      'Nazira',
      'Nazirul',
      'Ashita',
      'Matsushita',
      'Fukuda',
      'Pornchai',
      'Grape',
      'Swanky',
      'Babies',
      'Spesial',
      'Hakim Akmal',
      'Hakim_Akmal',
      'Classic',
      'Assassin',
      'Sussex',
      'Titan',
      'Bodohan',
      'Penistone',
      'Shoe',
      'Arsenal',
    ].forEach(allowed);
  });

  it('allows everyday Malaysian and gamer nicknames', () => {
    ['Anas', 'Aznal', 'Siti 99', 'Haziq_7', 'Ah Meng', 'Kumar', 'Mei Ling', 'xXPetalXx', 'Gardener01', 'Nur Aisyah', 'Tok Wan'].forEach(allowed);
  });

  it('tries 1 as both i and l', () => {
    expect(readings('1')).toEqual(['i', 'l']);
    blocked('s1ut'); // 1 as l
    blocked('sh1t'); // 1 as i
  });

  it('builds plain regex sources the database can use too', () => {
    expect(stretch('ass')).toBe('a+s+s+');
    for (const src of [ANYWHERE_SOURCE, WHOLE_SOURCE, ALLOW_SOURCE]) {
      expect(src).toMatch(/^[ a-z+|()?:]+$/); // only syntax that means the same in JavaScript and Postgres
    }
  });
});

describe('nickname check before posting', () => {
  it('gives a friendly message for bad nicknames', () => {
    expect(nicknameProblem('b1tch')).toBe('Please pick a friendlier nickname');
    expect(nicknameProblem('Cassandra')).toBeNull();
  });

  it('explains when the database rejects a nickname', () => {
    expect(classifyError(400, '{"message":"violates check constraint \\"nickname_clean\\""}').message).toBe(
      'Please pick a friendlier nickname',
    );
  });
});
