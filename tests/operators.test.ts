import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { operators, operatorStyle, type Operator } from '../src/lib/catalog';

describe('operator logos', () => {
  for (const op of Object.keys(operators) as Operator[]) {
    it(`${op} has a logo file under public/operators`, () => {
      const { logo } = operators[op];
      expect(logo).toMatch(new RegExp(`^/operators/${op}\\.(svg|png)$`));
      const file = `public${logo}`;
      expect(existsSync(file)).toBe(true);
      const bytes = readFileSync(file);
      if (logo.endsWith('.png')) expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      else {
        const svg = bytes.toString();
        expect(svg.trimStart().startsWith('<svg')).toBe(true);
        // Logos are drawn as plain shapes; nothing in them should run or load anything.
        expect(svg).not.toMatch(/<script|\son[a-z]+=|<foreignObject|<image|href="http/i);
      }
      expect(operatorStyle(op)['--logo']).toBe(`url(${logo})`);
    });
  }
});
