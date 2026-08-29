import { describe, expect, it } from 'vitest';
import { exportEventCommands, importEventCommands, type JsonGraph } from './eventCommands';
import { marshalEqual } from './marshalEqual';

let nextRubyId = 1;

function rubyArray(items: unknown[]): JsonGraph {
  const graph = {
    __class: 'Array',
    __id: nextRubyId,
    items
  };
  nextRubyId += 1;
  return graph;
}

function eventCommand(code: number, indent: number, parameters: unknown[]): JsonGraph {
  const graph = {
    __class: 'RPG::EventCommand',
    __id: nextRubyId,
    ivars: {
      '@code': code,
      '@indent': indent,
      '@parameters': rubyArray(parameters)
    }
  };
  nextRubyId += 1;
  return graph;
}

function commandListFixture(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(355, 1, ['puts "開始"']),
    eventCommand(655, 1, ['puts "世界"']),
    eventCommand(655, 1, ['puts "終わり"']),
    eventCommand(999, 0, ['不明', { nested: true }]),
    eventCommand(401, 0, ['表示テキスト'])
  ];
}

function commandListGraph(items: JsonGraph[]): JsonGraph {
  return {
    __class: 'Array',
    items
  };
}

describe('RMVA event command list import/export', () => {
  it('groups 355/655 script commands and exports the graph back with marshal equality', () => {
    const sourceGraph = commandListFixture();

    const imported = importEventCommands(sourceGraph);

    expect(imported).toHaveLength(3);
    expect(imported[0]).toMatchObject({
      code: 355,
      indent: 1,
      parameters: ['puts "開始"\nputs "世界"\nputs "終わり"']
    });
    expect(imported[0].__rmvaContinuations).toHaveLength(2);
    expect(imported[1]).toMatchObject({
      code: 999,
      indent: 0,
      parameters: ['不明', { nested: true }],
      opaque: '["不明",{"nested":true}]'
    });
    expect(imported[2]).toMatchObject({
      code: 401,
      indent: 0,
      parameters: ['表示テキスト']
    });

    const exported = exportEventCommands(imported);

    expect(exported.map((command) => command.ivars?.['@code'])).toEqual([355, 655, 655, 999, 401]);
    expect(exported.map((command) => command.ivars?.['@indent'])).toEqual([1, 1, 1, 0, 0]);
    expect(marshalEqual(commandListGraph(exported), commandListGraph(sourceGraph))).toBe(true);
  });
});
