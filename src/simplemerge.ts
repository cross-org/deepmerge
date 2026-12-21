// deno-lint-ignore-file no-explicit-any

/**
 * Checks whether a value is a plain object: created by an object literal, `new Object()`
 * or `Object.create(null)`, including plain objects from another realm (iframe, `vm` context).
 * Class instances, Dates, RegExps, Maps, Sets and arrays are not.
 *
 * @param {*} item - An item to evaluate.
 * @returns {boolean} True if the item is a plain object, false otherwise.
 */
function isObject(item: unknown): boolean {
    if (typeof item !== "object" || item === null) {
        return false;
    }
    const proto = Object.getPrototypeOf(item);
    // Object.prototype (of any realm) is the only standard prototype whose own prototype is null.
    return proto === null || Object.getPrototypeOf(proto) === null;
}

/**
 * Checks whether a top-level source should have its own enumerable keys merged into the result.
 * This covers plain objects and class instances; arrays, Maps and Sets are returned as-is.
 *
 * @param {*} item - An item to evaluate.
 * @returns {boolean} True if the item's keys should be merged, false otherwise.
 */
function isMergeableSource(item: unknown): item is object {
    return typeof item === "object" && item !== null && !Array.isArray(item) && !(item instanceof Map) &&
        !(item instanceof Set);
}

/**
 * Key that must never be merged, as writing it can replace the result's prototype or
 * modify Object.prototype (prototype pollution). `constructor` and `prototype` are safe to
 * keep as data: nested targets are always plain objects, so they cannot reach a real prototype.
 */
const UNSAFE_KEY = "__proto__";

/**
 * Performs a simple, recursive merge of multiple objects. This merge prioritizes
 * source objects later in the argument list, overwriting values from earlier sources.
 *
 * @template T - The expected type of the objects being merged.
 * @param {...T[]} sources - An array of objects to merge.
 * @returns {T} The merged object.
 */
export function simpleMerge<T>(...sources: T[]): T {
    const result = {} as T;
    const visited = new WeakMap<object, any>();

    return simpleMergeCore(result, visited, ...sources);
}

/**
 * Internal recursive function for the simpleMerge operation.
 *
 * @template T - The expected type of the objects being merged.
 * @param {T} current - The current merged object being built.
 * @param {WeakMap<object, any>} visited - A map to track visited objects and prevent circular references.
 * @param {...T[]} sources - The remaining objects to be merged.
 * @returns {T} The updated merged object.
 */
function simpleMergeCore<T>(current: T, visited: WeakMap<object, any>, ...sources: T[]): T {
    if (!sources.length) return current;
    const [source, ...rest] = sources;

    if (source === undefined || source === null) {
        return simpleMergeCore(current, visited, ...rest);
    }

    if (isMergeableSource(source)) {
        if (visited.has(source as object)) {
            return visited.get(source as object) as T;
        }

        visited.set(source as object, current as any);

        for (const key of Object.keys(source as object) as Array<keyof T & string>) {
            if (key === UNSAFE_KEY) continue;
            const sourceValue = source[key];

            if (isObject(sourceValue)) {
                const targetValue = (current as Record<string, any>)[key];
                (current as Record<string, any>)[key] = simpleMergeCore(
                    isObject(targetValue) ? targetValue : {},
                    visited,
                    sourceValue,
                );
            } else {
                (current as Record<string, any>)[key] = sourceValue;
            }
        }
    } else {
        return source as T;
    }

    return simpleMergeCore(current, visited, ...rest);
}
