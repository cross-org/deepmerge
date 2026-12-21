/**
 * @fileoverview This module provides a versatile deep object merging function (deepMerge)
 *               that works consistently across Deno, Bun, and Node.js. It offers
 *               customizable array merging strategies.
 */

/**
 * Optional options interface to control the deep merge process.
 *
 * * **`arrayMergeStrategy`**
 *     * **"combine"**: (default behavior) Appends arrays, preserving duplicates.
 *     * **"unique"**: Creates an array with only unique elements.
 *     * **"replace"**: Substitutes the target array entirely with the source array.
 *
 * * **`setMergeStrategy`**
 *     * **"combine"**: (default behavior) Adds new members to the target Set.
 *     * **"replace"**: Overwrites the target Set with the source Set.
 *
 * * **`mapMergeStrategy`**
 *     * **"combine"**: (default behavior) Merges with the source Map, replacing values for matching keys.
 *     * **"replace"**: Overwrites the target Map with the source Map.
 *
 * * **`dateMergeStrategy`**
 *     * **"replace"**: (default behavior) Overwrites the target Date with the source Date.
 *     * **"keepEarlier"**: Keeps the earlier Date
 *     * **"keepLater"**: Keeps the later Date
 *
 * * **`customMergeFunctions`**
 *     * Allows specifying custom merge functions for handling specific types or structures during the merge process.
 *     * Each key in this object corresponds to the constructor name of the value to be merged.
 *     * The function assigned to each key is used to merge values of that type.
 *     * **Key**: The constructor name of the values to be merged (e.g., "Date").
 *     * **Value**: A function that takes two parameters (`targetVal`, `sourceVal`) and returns the merged result.
 *     * Example:
 *         ```typescript
 *         {
 *             Date: (targetVal, sourceVal) => {
 *                 return targetVal < sourceVal ? targetVal : sourceVal;
 *             },
 *             Array: (targetArr, sourceArr) => {
 *                 if (!Array.isArray(targetArr)) {
 *                     targetArr = [];
 *                 }
 *                 if (!Array.isArray(sourceArr)) {
 *                     sourceArr = [];
 *                 }
 *                 return [...new Set([...targetArr, ...sourceArr])];
 *             }
 *         }
 *         ```
 */
interface DeepMergeOptions {
    arrayMergeStrategy?: "combine" | "unique" | "replace";
    setMergeStrategy?: "combine" | "replace";
    mapMergeStrategy?: "combine" | "replace";
    dateMergeStrategy?: "replace" | "keepEarlier" | "keepLater";
    customMergeFunctions?: {
        // deno-lint-ignore no-explicit-any
        [key: string]: (targetVal: any, sourceVal: any) => any; // For custom functions
    };
}

const DEFAULT_OPTIONS: DeepMergeOptions = {
    arrayMergeStrategy: "combine",
    setMergeStrategy: "combine",
    mapMergeStrategy: "combine",
    dateMergeStrategy: "replace",
};

/**
 * Represents basic primitive JavaScript data types.
 */
type Primitive = string | number | boolean | bigint | symbol | undefined | null;

/**
 * Represents a Map-like structure where keys can be strings, numbers, or symbols,
 * and values must be of a type that can be merged.
 */
type MergeableMap = Map<string | number | symbol, MergeableValue>;

/**
 * Represents a Set-like structure containing only mergeable values.
 */
type MergeableSet = Set<MergeableValue>;

/**
 * Represents an array-like structure containing only mergeable values.
 */
type MergeableArray = Array<MergeableValue>;

/**
 * Represents the types of values that can be included within objects,
 * Maps, Sets and arrays for the purpose of deep merging.
 */
type MergeableValue =
    | MergeableObject
    | MergeableMap
    | MergeableSet
    | MergeableArray
    | Primitive;

/**
 * Represents an object with string, number or symbol keys, where the
 * values can be any mergeable type (including nested objects, Maps,
 * Sets, arrays, or primitives).
 */
interface MergeableObject {
    [key: string | number | symbol]: MergeableValue;
}

/**
 * Checks whether a value is a plain object: created by an object literal, `new Object()`
 * or `Object.create(null)`, including plain objects from another realm (iframe, `vm` context).
 * Class instances, Dates, RegExps, Maps, Sets and arrays are not.
 *
 * @param {*} item - An item to evaluate.
 * @returns {boolean} True if the item is a plain object, false otherwise.
 */
function isObject(item: unknown): item is MergeableObject {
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
 * Checks whether an object has an own property. Equivalent to `Object.hasOwn`, which is not
 * available before ES2022 (e.g. Node.js < 16.9, Safari < 15.4).
 *
 * @param {object} obj - The object to check.
 * @param {string} key - The property name.
 * @returns {boolean} True if the property is an own property of the object.
 */
function hasOwn(obj: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Performs a deep merge of objects, handling arrays, Maps, Sets, and primitives.
 * Supports multiple source objects.
 *
 * **Customizing Behavior with the attached `deepMerge.withOptions()` method**
 *
 * `.withOptions()` allows you to create a modified version of `deepMerge` with
 * pre-configured merge behavior. For instance:
 *
 * ```javascript
 * const combineUniqueArrays = deepMerge.withOptions({ arrayMergeStrategy: 'unique' });
 *
 * const combined = combineUniqueArrays({ arr: [1, 2] }, { arr: [2, 3] });
 *
 * // combined.arr = [1, 2, 3]
 * ```
 *
 * @template T
 * @param {T} target - The base object to merge into.
 * @param {...T} sources - One or more source objects to merge.
 * @returns {T} The merged result.
 */
function deepMerge<T>(...sources: T[]): T {
    const result = {} as T;
    const visited = new WeakMap<object, MergeableValue>();
    return deepMergeCore(result, { ...DEFAULT_OPTIONS }, visited, ...sources);
}

/**
 * Creates a variation of the deepMerge function that applies provided options.
 *
 * @template T
 * @param {DeepMergeOptions} options - Options to control the merge behavior.
 * @param {...T} sources - Source objects.
 * @returns {T} The merged result.
 */
deepMerge.withOptions = function <T>(options: DeepMergeOptions, ...sources: T[]): T {
    const result = {} as T;
    const visited = new WeakMap<object, MergeableValue>();
    return deepMergeCore(result, { ...DEFAULT_OPTIONS, ...options }, visited, ...sources);
};

/**
 * Core recursive function for deep merging objects. This function handles the logic
 * of merging nested objects, arrays, Maps, Sets, and primitives, while taking
 * into account the provided merge options.
 *
 * @template T
 * @param {DeepMergeOptions} options - Controls merge behavior, particularly for arrays.
 * @param {...T} sources - One or more source objects to merge (processed recursively).
 * @returns {T} The deeply merged result.
 */
function deepMergeCore<T>(
    current: T,
    options: DeepMergeOptions,
    visited: WeakMap<object, MergeableValue>,
    ...sources: T[]
): T {
    if (!sources.length) return current;
    const [source, ...rest] = sources;

    if (source === undefined || source === null) {
        return deepMergeCore(current, options, visited, ...rest);
    }

    if (isMergeableSource(source)) {
        if (visited.has(source)) {
            return visited.get(source) as T;
        }

        visited.set(source, current as MergeableObject);

        for (const key of Object.keys(source)) {
            if (key === UNSAFE_KEY) continue;
            const sourceValue = (source as MergeableObject)[key];
            // Read the type name from the prototype, never from the value's own (possibly user-supplied)
            // `constructor` key. Falsy values (0, "", false, null, undefined) never reach custom functions.
            const constructorName: string | undefined = sourceValue
                ? Object.getPrototypeOf(sourceValue)?.constructor?.name
                : undefined;
            // Functions may be own or inherited properties of customMergeFunctions, but built-in
            // Object.prototype members (e.g. `toString`) are never treated as custom merge functions.
            const customMergeFunction = constructorName && options.customMergeFunctions
                ? options.customMergeFunctions[constructorName]
                : undefined;
            const isCustomMergeFunction = typeof customMergeFunction === "function" &&
                customMergeFunction !== (Object.prototype as Record<string, unknown>)[constructorName!];
            // Only the result's own value is the merge target. Inherited members such as `constructor` or
            // `toString` are not, so keys with those names merge like any other key instead of crashing.
            const targetValue = hasOwn(current as object, key) ? (current as MergeableObject)[key] : undefined;

            if (isCustomMergeFunction) {
                (current as MergeableObject)[key] = customMergeFunction!(targetValue, sourceValue);
            } else if (sourceValue instanceof Map) {
                switch (options.mapMergeStrategy) {
                    case "replace":
                        (current as MergeableObject)[key] = new Map(sourceValue as MergeableMap);
                        break;
                    case "combine":
                    default:
                        (current as MergeableObject)[key] = new Map([
                            ...(targetValue as MergeableMap) || [],
                            ...(sourceValue as MergeableMap),
                        ]);
                }
            } else if (sourceValue instanceof Set) {
                switch (options.setMergeStrategy) {
                    case "replace":
                        (current as MergeableObject)[key] = new Set(sourceValue as MergeableSet);
                        break;
                    case "combine":
                    default:
                        (current as MergeableObject)[key] = new Set([
                            ...(targetValue as MergeableSet) || [],
                            ...(sourceValue as MergeableSet),
                        ]);
                }
            } else if (Array.isArray(sourceValue)) {
                switch (options.arrayMergeStrategy) {
                    case "unique":
                        (current as MergeableObject)[key] = Array.from(
                            new Set([
                                ...(targetValue as MergeableArray) || [],
                                ...(sourceValue as MergeableArray),
                            ]),
                        );
                        break;
                    case "replace":
                        (current as MergeableObject)[key] = [...(sourceValue as MergeableArray)];
                        break;
                    case "combine":
                    default:
                        (current as MergeableObject)[key] = [
                            ...(targetValue as MergeableArray) || [],
                            ...(sourceValue as MergeableArray),
                        ];
                }
            } else if (sourceValue instanceof Date) {
                if (!(targetValue instanceof Date)) {
                    (current as MergeableObject)[key] = sourceValue;
                } else {
                    const targetGetTime = (targetValue as unknown as Date).getTime();
                    const sourceGetTime = sourceValue.getTime();

                    switch (options.dateMergeStrategy) {
                        case "keepEarlier":
                            (current as MergeableObject)[key] = targetGetTime < sourceGetTime
                                ? targetValue
                                : sourceValue;
                            break;
                        case "keepLater":
                            (current as MergeableObject)[key] = targetGetTime > sourceGetTime
                                ? targetValue
                                : sourceValue;
                            break;
                        default:
                            (current as MergeableObject)[key] = sourceValue;
                    }
                }
            } else if (isObject(sourceValue)) {
                (current as MergeableObject)[key] = deepMergeCore(
                    isObject(targetValue) ? targetValue : {},
                    options,
                    visited,
                    sourceValue,
                );
            } else {
                (current as MergeableObject)[key] = sourceValue;
            }
        }
    } else {
        return source as T;
    }

    return deepMergeCore(current, options, visited, ...rest);
}

export { deepMerge };
export type { DeepMergeOptions };
