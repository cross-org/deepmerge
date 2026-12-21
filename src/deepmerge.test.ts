import { runInNewContext } from "node:vm";
import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { deepMerge, type DeepMergeOptions } from "./deepmerge.ts";

test("Basic deepMerge scenario", () => {
    const options: DeepMergeOptions = {
        arrayMergeStrategy: "unique",
        setMergeStrategy: "combine",
        mapMergeStrategy: "combine",
    };

    const obj1 = {
        arr: [1, 2, 3],
        mySet: new Set(["a", "b"]),
        myMap: new Map([["x", 1], ["y", 2]]),
    };

    const obj2 = {
        arr: [3, 4, 5],
        mySet: new Set(["c"]),
        myMap: new Map([["y", 3]]),
    };

    const merged = deepMerge.withOptions(options, obj1, obj2);

    assertEquals(Array.from(merged.arr), [1, 2, 3, 4, 5]);
    assertEquals(Array.from(merged.mySet), ["a", "b", "c"]);
    assertEquals(Array.from(merged.myMap), [["x", 1], ["y", 3]]);
});

test("Array Combine", () => {
    const obj1 = { arr: [1, 2, 3] };
    const obj2 = { arr: [3, 4, 5] };
    const merged = deepMerge.withOptions({ arrayMergeStrategy: "combine" }, obj1, obj2);

    assertEquals(Array.from(merged.arr), [1, 2, 3, 3, 4, 5]);
});

test("Array Unique", () => {
    const obj1 = { arr: [1, 2, 3] };
    const obj2 = { arr: [3, 4, 5] };
    const merged = deepMerge.withOptions({ arrayMergeStrategy: "unique" }, obj1, obj2);

    assertEquals(Array.from(merged.arr), [1, 2, 3, 4, 5]);
});

test("Array Replace", () => {
    const obj1 = { arr: [1, 2, 3] };
    const obj2 = { arr: [3, 4, 5] };
    const merged = deepMerge.withOptions({ arrayMergeStrategy: "replace" }, obj1, obj2);

    assertEquals(Array.from(merged.arr), [3, 4, 5]);
});

test("Set Combine", () => {
    const obj1 = { mySet: new Set(["a", "b"]) };
    const obj2 = { mySet: new Set(["c"]) };
    const merged = deepMerge.withOptions({ setMergeStrategy: "combine" }, obj1, obj2);

    assertEquals(Array.from(merged.mySet), ["a", "b", "c"]);
});

test("Set Replace", () => {
    const obj1 = { mySet: new Set(["a", "b"]) };
    const obj2 = { mySet: new Set(["c"]) };
    const merged = deepMerge.withOptions({ setMergeStrategy: "replace" }, obj1, obj2);

    assertEquals(Array.from(merged.mySet), ["c"]);
});

test("Map Combine", () => {
    const obj1 = { myMap: new Map([["x", 1], ["y", 2]]) };
    const obj2 = { myMap: new Map([["y", 3]]) };
    const merged = deepMerge.withOptions({ mapMergeStrategy: "combine" }, obj1, obj2);

    assertEquals(Array.from(merged.myMap), [["x", 1], ["y", 3]]);
});

test("Map Replace", () => {
    const obj1 = { myMap: new Map([["x", 1], ["y", 2]]) };
    const obj2 = { myMap: new Map([["y", 3]]) };
    const merged = deepMerge.withOptions({ mapMergeStrategy: "replace" }, obj1, obj2);

    assertEquals(Array.from(merged.myMap), [["y", 3]]);
});

test("Basic deepMerge scenario with undefined", () => {
    const obj1 = {
        arr: [1, 2, 3],
    };

    const obj2 = {
        arr: [3, 4, 5],
    };

    const merged = deepMerge(obj1, undefined, obj2);
    const mergedObj = merged!;

    assertEquals(Array.from(mergedObj.arr), [1, 2, 3, 3, 4, 5]);
});

test("Date keepEarlier", () => {
    const earlier = new Date("2023-01-01");
    const later = new Date("2024-06-15");
    const obj1 = { date: earlier };
    const obj2 = { date: later };
    const merged = deepMerge.withOptions({ dateMergeStrategy: "keepEarlier" }, obj1, obj2);

    assertEquals(merged.date.getTime(), earlier.getTime());
});

test("Date keepLater", () => {
    const earlier = new Date("2023-01-01");
    const later = new Date("2024-06-15");
    const obj1 = { date: later };
    const obj2 = { date: earlier };
    const merged = deepMerge.withOptions({ dateMergeStrategy: "keepLater" }, obj1, obj2);

    assertEquals(merged.date.getTime(), later.getTime());
});

test("customMergeFunctions overrides Date and Array", () => {
    const options: DeepMergeOptions = {
        customMergeFunctions: {
            Date: (targetVal, sourceVal) => (targetVal > sourceVal ? targetVal : sourceVal),
            Array: (targetArr, sourceArr) => {
                const t = Array.isArray(targetArr) ? targetArr : [];
                const s = Array.isArray(sourceArr) ? sourceArr : [];
                return [...new Set([...t, ...s])];
            },
        },
    };
    const obj1 = {
        date: new Date("2023-06-01"),
        arr: [1, 2, 2, 3],
    };
    const obj2 = {
        date: new Date("2024-01-01"),
        arr: [2, 3, 4],
    };
    const merged = deepMerge.withOptions(options, obj1, obj2);

    assertEquals(merged.date.getTime(), new Date("2024-01-01").getTime());
    assertEquals(merged.arr, [1, 2, 3, 4]);
});

test("circular reference - object referencing itself", () => {
    const obj: Record<string, unknown> = { a: 1, b: { c: 2 } };
    obj.self = obj;

    const merged = deepMerge(obj);
    assertEquals(merged.a, 1);
    assertEquals((merged.b as Record<string, unknown>).c, 2);
    assertEquals(merged.self, merged);
});

test("circular reference - A references B references A", () => {
    const a: Record<string, unknown> = { id: "a", x: 1 };
    const b: Record<string, unknown> = { id: "b", y: 2 };
    a.ref = b;
    b.ref = a;

    const merged = deepMerge(a);
    assertEquals(merged.id, "a");
    assertEquals(merged.x, 1);
    assertEquals((merged.ref as Record<string, unknown>).id, "b");
    assertEquals((merged.ref as Record<string, unknown>).y, 2);
    assertEquals((merged.ref as Record<string, unknown>).ref, merged);
});

test("prototype pollution - __proto__ key is ignored", () => {
    const malicious = JSON.parse('{"__proto__":{"pollutedDeepProto":true},"safe":1}');
    const merged = deepMerge({}, malicious);
    assertEquals(({} as Record<string, unknown>).pollutedDeepProto, undefined);
    assertEquals(Object.hasOwn(merged, "__proto__"), false);
    assertEquals(merged.safe, 1);
});

test("prototype pollution - constructor.prototype key is ignored", () => {
    const malicious = JSON.parse('{"constructor":{"prototype":{"pollutedDeepCtor":true}}}');
    deepMerge({}, malicious);
    deepMerge.withOptions({ arrayMergeStrategy: "unique" }, {}, malicious);
    assertEquals(({} as Record<string, unknown>).pollutedDeepCtor, undefined);
});

test("RegExp values are kept as-is", () => {
    const regex = /abc/gi;
    const merged = deepMerge({ regex: /old/ }, { regex });
    assertEquals(merged.regex, regex);
});

test("nested class instances are still merged key by key into a plain copy (1.x behavior)", () => {
    class Point {
        constructor(public x: number, public y: number) {}
    }
    const point = new Point(1, 2);
    const merged = deepMerge<Record<string, unknown>>({ point: { z: 3 } }, { point });
    assertEquals(merged.point, { x: 1, y: 2, z: 3 });
    assertEquals(merged.point instanceof Point, false);
});

test("plain object replaces a non-plain target value instead of mutating it", () => {
    const date = new Date(0);
    const merged = deepMerge<Record<string, unknown>>({ a: date }, { a: { b: 1 } });
    assertEquals(merged.a, { b: 1 });
    assertEquals(Object.keys(date).length, 0);
});

test("null-prototype objects are merged", () => {
    const source = Object.assign(Object.create(null), { a: { b: 1 } });
    const merged = deepMerge.withOptions<Record<string, unknown>>(
        { customMergeFunctions: { Date: (_t, s) => s } },
        { a: { c: 2 } },
        source,
    );
    assertEquals(merged.a, { b: 1, c: 2 });
});

test("Array Replace returns a copy, not the source array", () => {
    const source = [1, 2];
    const merged = deepMerge.withOptions({ arrayMergeStrategy: "replace" }, { arr: [0] }, { arr: source });
    assertEquals(merged.arr, [1, 2]);
    assertEquals(merged.arr === source, false);
    merged.arr.push(3);
    assertEquals(source, [1, 2]);
});

test("class instance as a top-level source is merged, not returned as the result", () => {
    class Cfg {
        a = 1;
    }
    const merged = deepMerge<object>({ x: 1 }, new Cfg(), { y: 2 });
    assertEquals(merged, { x: 1, a: 1, y: 2 });
    assertEquals(merged instanceof Cfg, false);
});

test("data keys named constructor and prototype are kept", () => {
    const merged = deepMerge<Record<string, unknown>>(
        { schema: { prototype: "v1" } },
        { prototype: "v1", constructor: "Foo", name: "x", schema: { constructor: { name: "Bar" } } },
    );
    assertEquals(merged.prototype, "v1");
    assertEquals(merged.constructor as unknown, "Foo");
    assertEquals(merged.name, "x");
    assertEquals(merged.schema, { prototype: "v1", constructor: { name: "Bar" } });
    assertEquals(({} as Record<string, unknown>).name, undefined);
});

test("plain objects from another realm are deep-merged and copied", () => {
    const foreign = runInNewContext("({ y: 2, nested: { z: 3 } })");
    const merged = deepMerge<Record<string, Record<string, unknown>>>({ a: { x: 1 } }, { a: foreign });
    assertEquals(merged.a, { x: 1, y: 2, nested: { z: 3 } });
    assertEquals(merged.a === foreign, false);
    assertEquals(merged.a.nested === foreign.nested, false);
});

test("customMergeFunctions skip falsy values and ignore a spoofed constructor key", () => {
    const calls: unknown[] = [];
    const merged = deepMerge.withOptions<Record<string, unknown>>(
        {
            customMergeFunctions: {
                Number: (t, s) => {
                    calls.push(s);
                    return (t ?? 0) + s;
                },
                Date: (_t, s) => s.getTime(),
            },
        },
        { n: 1, zero: 5 },
        { n: 2, zero: 0, empty: "", no: false, d: { constructor: { name: "Date" } } },
    );
    assertEquals(calls, [1, 5, 2]);
    assertEquals(merged.n, 3);
    assertEquals(merged.zero, 0);
    assertEquals(merged.d, { constructor: { name: "Date" } });
});

test("customMergeFunctions entries set to undefined are ignored", () => {
    const date = new Date(0);
    const merged = deepMerge.withOptions({ customMergeFunctions: { Date: undefined! } }, { d: date });
    assertEquals(merged.d, date);
});

test("arrays, Sets and Maps under Object.prototype member names merge without crashing", () => {
    const merged = deepMerge<Record<string, unknown>>(
        JSON.parse('{"constructor":[1],"toString":[2]}'),
        { constructor: [3], valueOf: new Set([1]), hasOwnProperty: new Map([["a", 1]]) },
    );
    assertEquals(merged.constructor as unknown, [1, 3]);
    assertEquals(merged.toString as unknown, [2]);
    assertEquals(merged.valueOf as unknown, new Set([1]));
    assertEquals(merged.hasOwnProperty as unknown, new Map([["a", 1]]));
    const unique = deepMerge.withOptions<Record<string, unknown>>({ arrayMergeStrategy: "unique" }, {
        toString: [1, 1],
    });
    assertEquals(unique.toString as unknown, [1]);
});

test("customMergeFunctions receive undefined, not an inherited member, as the target", () => {
    const targets: unknown[] = [];
    deepMerge.withOptions(
        { customMergeFunctions: { Array: (t, s) => (targets.push(t), s) } },
        { constructor: [1] },
    );
    assertEquals(targets, [undefined]);
});

test("customMergeFunctions inherited from a prototype are used", () => {
    const functions = Object.create({ Date: () => "custom" });
    const merged = deepMerge.withOptions<Record<string, unknown>>(
        { customMergeFunctions: functions },
        { d: new Date(0) },
    );
    assertEquals(merged.d, "custom");
});

test("Object.prototype members are never used as custom merge functions", () => {
    // A class whose name matches an Object.prototype member ("toString").
    const Named = ({
        toString: class {
            v = 1;
        },
    }).toString;
    const merged = deepMerge.withOptions<Record<string, unknown>>({ customMergeFunctions: {} }, { a: new Named() });
    assertEquals(merged.a, { v: 1 });
});
