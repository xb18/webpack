/*
	MIT License https://www.opensource.org/licenses/mit-license.php
	Author Natsu @xiaoxiaojx
*/

"use strict";

/** @import WorkerPool, { RunJobOptions } from "./WorkerPool.js" */
/** @import { CloneableValue } from "./protocol.js" */
/**
 * Constraint for a worker module: any exports. Only the ones a caller runs
 * need to be functions.
 * @typedef {Record<string, unknown>} WorkerModule
 */

/**
 * Untyped facade: every method takes and returns cloneable values.
 * @typedef {Record<string, (...args: CloneableValue[]) => CloneableValue | Promise<CloneableValue>>} WorkerDefaultModule
 */

/**
 * Options for `compiler.worker()`. Fields reuse the jest-worker or thread-loader name when the purpose matches.
 * @typedef {object} WorkerOptions
 * @property {number=} numWorkers without `experiments.threads`, run on up to this many threads (at most one less than the CPUs) instead of inline; `0` runs inline. Ignored when `experiments.threads` is set, which configures the threads.
 * @property {((method: string, ...args: CloneableValue[]) => string | null | undefined)=} computeWorkerKey as in jest-worker: calls that return the same key run on the thread that ran the first of them, while it lives, so state the module keeps between calls (a TypeScript program, a warm cache) is reused; a call returning `null` or `undefined` goes to any thread
 */

/**
 * A module path bound to the compiler's worker pool. Calls run on a thread when available, inline otherwise.
 * @template {WorkerModule} [M=WorkerDefaultModule] exports of the worker module
 * @since 5.113.0
 * @experimental
 */
class Worker {
	/**
	 * @param {WorkerPool} pool the compiler's pool
	 * @param {string} module absolute path of the module
	 * @param {WorkerOptions=} options options
	 * @param {RunJobOptions=} jobOptions what every call passes to the pool, e.g. the compiler's retry policy
	 */
	constructor(pool, module, options, jobOptions) {
		this._pool = pool;
		this._module = module;
		this._options = options;
		this._jobOptions = jobOptions;
	}

	/**
	 * Calls one export of the module.
	 * @template {keyof M & string} K
	 * @param {K} method name of the export
	 * @param {Parameters<Extract<M[K], (...args: never[]) => void>>} args arguments
	 * @returns {Promise<Awaited<ReturnType<Extract<M[K], (...args: never[]) => void>>>>} what the method returned
	 */
	run(method, ...args) {
		if (typeof method !== "string" || method.length === 0) {
			return Promise.reject(
				new TypeError("'method' must be a non-empty string")
			);
		}
		return /** @type {Promise<Awaited<ReturnType<Extract<M[K], (...args: never[]) => void>>>>} */ (
			this._run(method, args)
		);
	}

	/**
	 * @param {string} method name of the export
	 * @param {CloneableValue[]} args arguments
	 * @returns {Promise<CloneableValue>} what the method returned
	 */
	_run(method, args) {
		/** @type {RunJobOptions | undefined} */
		let options;
		try {
			options = this._withKey(method, args);
		} catch (error) {
			// a throwing key function rejects like the call would, not synchronously
			return Promise.reject(error);
		}
		return this._pool.runJob(this._module, method, args, options);
	}

	/**
	 * @param {string} method name of the export
	 * @param {CloneableValue[]} args arguments
	 * @returns {RunJobOptions | undefined} the job options, with the call's key
	 */
	_withKey(method, args) {
		const computeWorkerKey =
			this._options === undefined ? undefined : this._options.computeWorkerKey;
		if (typeof computeWorkerKey !== "function") return this._jobOptions;
		const key = computeWorkerKey(method, ...args);
		if (key === null || key === undefined) return this._jobOptions;
		return { ...this._jobOptions, key: String(key) };
	}
}

module.exports = Worker;
