import { assertEquals } from "@std/assert";
import { test } from "@cross/test";
import { simpleMerge } from "./simplemerge.ts";

test("Basic simpleMerge scenario", () => {
    interface MergeableObj {
        a?: number;
        b?: {
            c?: number;
            d?: number;
            e?: number;
        };
    }

    const object1: MergeableObj = {
        a: 1,
        b: {
            c: 2,
            d: 1,
            e: 3,
        },
    };
    const object2: MergeableObj = {
        b: {
            d: 3,
        },
    };

    const merged = simpleMerge(object1, object2);
    assertEquals(merged.a, 1);
    assertEquals(typeof merged.b, "object");
    assertEquals(merged.b!.c, 2);
    assertEquals(merged.b!.d, 3);
    assertEquals(merged.b!.e, 3);
});

test("Basic simpleMerge scenario with undefined", () => {
    const obj1 = {
        arr: [1, 2, 3],
    };

    const obj2 = {
        arr: [3, 4, 5],
    };

    const merged = simpleMerge(obj1, undefined, obj2);
    const mergedObj = merged!;

    assertEquals(Array.from(mergedObj.arr), [3, 4, 5]);
});

test("simpleMerge keeps Dates and other non-plain objects", () => {
    const date = new Date(0);
    const regex = /abc/;
    const merged = simpleMerge<Record<string, unknown>>({ a: 1 }, { d: date, r: regex });
    assertEquals(merged.d, date);
    assertEquals(merged.d instanceof Date, true);
    assertEquals(merged.r, regex);
});

test("simpleMerge prototype pollution - __proto__ and constructor.prototype are ignored", () => {
    simpleMerge({}, JSON.parse('{"__proto__":{"pollutedSimpleProto":true}}'));
    simpleMerge({}, JSON.parse('{"constructor":{"prototype":{"pollutedSimpleCtor":true}}}'));
    const empty = {} as Record<string, unknown>;
    assertEquals(empty.pollutedSimpleProto, undefined);
    assertEquals(empty.pollutedSimpleCtor, undefined);
});

test("simpleMerge merges a class instance source and keeps constructor/prototype data keys", () => {
    class Cfg {
        a = 1;
    }
    const merged = simpleMerge<object>({ x: 1 }, new Cfg(), {
        y: 2,
        prototype: "p",
        constructor: "c",
    });
    assertEquals(merged, { x: 1, a: 1, y: 2, prototype: "p", constructor: "c" });
});
