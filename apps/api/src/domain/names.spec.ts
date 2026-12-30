import { expect, it } from 'vitest';
import { byName } from './names.js';

it('names sort as people expect, then by id', () => {
  const inOrder = [
    { id: '7', name: 'alder' },
    { id: '6', name: 'Bramble' },
    { id: '1', name: 'Eastmoor' },
    { id: '2', name: 'Eastmoor' },
    { id: '5', name: 'Éclair' },
    { id: '4', name: 'foxglove' },
    { id: '3', name: 'Zurich' },
  ];

  expect(inOrder.toSorted(byName)).toEqual(inOrder);
  expect(inOrder.toReversed().toSorted(byName)).toEqual(inOrder);
});
