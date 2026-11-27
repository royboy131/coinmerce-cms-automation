/**
 * Shared types for the News Article Generator.
 * JSDoc only; no runtime types.
 * @module types
 */

/**
 * @typedef {object} MessariAsset
 * @property {string} id
 * @property {string} name
 * @property {string} slug
 * @property {string} [symbol]
 */

/**
 * @typedef {object} MessariSource
 * @property {string} id
 * @property {string} sourceName
 * @property {string} sourceType
 */

/**
 * @typedef {object} MessariArticle
 * @property {MessariAsset[]} assets
 * @property {number} [publishTimeMillis]
 * @property {string} [publishTime]
 * @property {MessariSource} source
 * @property {string} title
 * @property {string} url
 * @property {string|null} [description]
 * @property {string|null} [sourceBody] - Full plain-text body fetched from the article URL.
 * @property {string|null} [category]
 * @property {string|null} [subcategory]
 * @property {Array<{ symbol?: string; sentiment?: number }>} [sentiment]
 */
