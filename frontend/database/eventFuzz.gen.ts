import fc from 'fast-check';
import type { RmvaEventCommand } from '../eventCommands';

const strings = fc.string({ minLength: 0, maxLength: 24 }).map((value) => `${value} 测试`);
const id = fc.integer({ min: 1, max: 99 });
const coordinate = fc.integer({ min: 0, max: 999 });
const flag = fc.boolean();
const operation = fc.integer({ min: 0, max: 1 });
const eventCode = fc.integer({ min: 1, max: 999 });

export const supportedCommandCodes = new Set<number>([
  101, 102, 105, 108, 111, 112, 113, 115, 117, 118, 119, 121, 122, 123, 124, 125, 126, 127, 128, 129,
  132, 133, 134, 135, 136, 137, 138, 201, 202, 203, 204, 205, 206, 211, 212, 213, 214, 216, 217, 221,
  222, 223, 224, 225, 230, 231, 232, 233, 234, 235, 236, 241, 242, 243, 244, 245, 246, 249, 250, 251,
  261, 284, 285, 301, 302, 303, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322, 323, 324,
  340, 351, 352, 353, 354, 355, 401, 402, 403, 404, 408, 411, 412, 413, 505, 601, 602, 603, 604, 605, 655
]);

function command(code: number, indent: number, parameters: unknown[]): RmvaEventCommand {
  return { code, indent, parameters };
}

function audioFile(name: string, volume: number, pitch: number): object {
  return { __class: 'RPG::AudioFile', ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
}

function rubyArray(items: unknown[]): object {
  return { __class: 'Array', items };
}

function moveRoute(): object {
  return {
    __class: 'RPG::MoveRoute',
    ivars: {
      '@repeat': false,
      '@skippable': true,
      '@wait': false,
      '@list': { __class: 'Array', items: [{ __class: 'RPG::MoveCommand', ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }] }
    }
  };
}

function leafArbitrary(indent: number): fc.Arbitrary<RmvaEventCommand[]> {
  const single = fc.oneof(
    fc.tuple(id, id, operation).map(([startId, endId, value]) => [command(121, indent, [startId, endId, value])]),
    fc.tuple(id, operation).map(([, value]) => [command(123, indent, [['A', 'B', 'C', 'D'][value % 4], value])]),
    fc.integer({ min: 0, max: 600 }).map((frames) => [command(230, indent, [frames])]),
    fc.tuple(operation, operation, coordinate).map((parameters) => [command(125, indent, parameters)]),
    fc.tuple(id, operation, operation, coordinate).map((parameters) => [command(126, indent, parameters)]),
    fc.tuple(id, operation, operation, coordinate, flag).map((parameters) => [command(127, indent, parameters)]),
    fc.tuple(id, id, operation, operation, coordinate).map((parameters) => [command(122, indent, parameters)]),
    strings.map((name) => [command(118, indent, [name])]),
    strings.map((name) => [command(119, indent, [name])]),
    fc.tuple(id, coordinate).map((parameters) => [command(303, indent, parameters)]),
    fc.tuple(id, strings, coordinate, strings, coordinate).map((parameters) => [command(322, indent, parameters)]),
    fc.tuple(fc.integer({ min: 0, max: 2 }), strings, coordinate).map((parameters) => [command(323, indent, parameters)]),
    fc.tuple(id, coordinate, operation, operation, coordinate, flag).map((parameters) => [command(311, indent, parameters)]),
    fc.tuple(id, coordinate, operation, id).map((parameters) => [command(313, indent, parameters)]),
    fc.tuple(id, strings, operation, operation, coordinate, coordinate, coordinate, coordinate, coordinate, operation).map((parameters) => [command(231, indent, parameters)]),
    fc.tuple(id, coordinate).map((parameters) => [command(233, indent, parameters)]),
    id.map((pictureId) => [command(235, indent, [pictureId])]),
    fc.tuple(strings, fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 })).map(([name, volume, pitch]) => [command(241, indent, [audioFile(name, volume, pitch)])]),
    fc.tuple(fc.constantFrom('none', 'rain', 'storm', 'snow'), coordinate, coordinate, flag).map(([weather, power, duration, wait]) => [command(236, indent, [{ __symbol: weather }, power, duration, wait])]),
    fc.tuple(strings, flag, flag, coordinate, coordinate).map((parameters) => [command(284, indent, parameters)]),
    fc.tuple(id, fc.integer({ min: -1, max: 10 })).map((parameters) => [command(205, indent, [parameters[1], moveRoute()]), command(505, indent, [{ __class: 'RPG::MoveCommand', ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }])]),
    fc.constantFrom(113, 115, 206, 214, 217, 221, 222, 243, 244, 251, 340, 351, 352, 353, 354).map((code) => [command(code, indent, [])])
  );
  const runs = fc.oneof(
    fc.tuple(strings, fc.array(strings, { minLength: 0, maxLength: 3 })).map(([face, lines]) => [command(101, indent, [face, 0, 0, 2]), ...lines.map((line) => command(401, indent, [line]))]),
    fc.array(strings, { minLength: 1, maxLength: 4 }).map((lines) => lines.map((line, index) => command(index === 0 ? 108 : 408, indent, [line]))),
    fc.array(strings, { minLength: 1, maxLength: 3 }).map((lines) => [command(355, indent, [lines[0]]), ...lines.slice(1).map((line) => command(655, indent, [line]))]),
    fc.array(fc.tuple(fc.integer({ min: 0, max: 2 }), id, operation, coordinate), { minLength: 1, maxLength: 3 }).map((goods) => [command(302, indent, [...goods[0], false]), ...goods.slice(1).map((good) => command(605, indent, good))])
  );
  return fc.oneof(single, runs);
}

function blockArbitrary(indent: number, depth: number): fc.Arbitrary<RmvaEventCommand[]> {
  const nested: fc.Arbitrary<RmvaEventCommand[]> = depth < 3
    ? commandsArbitrary(indent + 1, depth + 1)
    : fc.constant<RmvaEventCommand[]>([]);
  const ifBlock = fc.tuple(nested, fc.boolean(), nested).map(([thenBody, hasElse, elseBody]) => [
    command(111, indent, [0, 1, 0]), ...thenBody,
    ...(hasElse ? [command(411, indent, []), ...elseBody] : []), command(412, indent, [])
  ]);
  const loop = nested.map((body) => [command(112, indent, []), ...body, command(413, indent, [])]);
  const choices = fc.tuple(fc.array(nested, { minLength: 1, maxLength: 3 }), fc.boolean(), nested).map(([bodies, hasCancel, cancelBody]) => [
    command(102, indent, [rubyArray(bodies.map((_, index) => `Choice ${index + 1}`)), 0]),
    ...bodies.flatMap((body, index) => [command(402, indent, [index, `Choice ${index + 1}`]), ...body]),
    ...(hasCancel ? [command(403, indent, []), ...cancelBody] : []), command(404, indent, [])
  ]);
  const battle: fc.Arbitrary<RmvaEventCommand[]> = fc.oneof(
    fc.constant<RmvaEventCommand[]>([command(301, indent, [0, 1, false, false])]),
    fc.tuple(nested, nested, nested).map(([win, escape, lose]) => [
      command(301, indent, [0, 1, true, true]), command(601, indent, []), ...win,
      command(602, indent, []), ...escape, command(603, indent, []), ...lose, command(604, indent, [])
    ])
  );
  return fc.oneof(leafArbitrary(indent), ifBlock, loop, choices, battle);
}

function commandsArbitrary(indent: number, depth: number): fc.Arbitrary<RmvaEventCommand[]> {
  return fc.array(blockArbitrary(indent, depth), { minLength: 0, maxLength: 4 }).map((blocks) => blocks.flat());
}

/** Valid RGSS command lists with structural rows at sibling indent and bodies at indent + 1. */
export const eventCommandListArbitrary: fc.Arbitrary<RmvaEventCommand[]> = commandsArbitrary(0, 0).map((commands) => [
  ...commands,
  command(0, 0, [])
]);

export const eventCodeArbitrary = eventCode;
