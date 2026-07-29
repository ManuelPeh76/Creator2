
/**
 * @name Creator2
 * @module Beautifier
 * 
 * @author ManuelPeh
 * @file beautifier.js
 * @copyright © 2026 By Manuel Pelzer
 * @github https://github.com/ManuelPeh76/Creator2
 * @license MIT
 * 
 */

const beautifier = {
    html: {
        "html-minifier-terser": async text => {
            const { minify } = require('html-minifier-terser');
            try {
                const options = { collapseWhitespace: false, removeComments: false, minifyCSS: false, minifyJS: false, preserveLineBreaks: true, indentSize: 4 };
                return await minify(text, options);
            } catch {
                return text;
            }
        },
        "js-beautify": async text => {
            const beautify = require('js-beautify');
            try { 
                return beautify.html(text, { indent_size: 4 });
            } catch {
                return text;
            }
        }                
    },
    js: {
        terser: async text => {
            const { minify } = require("terser");
            try {
                const options = { output: { beautify: true, indent_level: 4 }};
                return (await minify(text, options)).code;
            } catch {
                return text;
            }
        },
        "js-beautify": async text => {
            const beautify = require('js-beautify');
            try { 
                return beautify.js(text, { indent_size: 4 });
            } catch {
                return text;
            }
        }
    },
    css: {
        "clean-css": async text => {
            const CleanCSS = require("clean-css");
            try {
                const options = { level: 2, format: 'beautify' };
                return (new CleanCSS(options).minify(text)).styles;
            } catch {
                return text;
            }
        },
        "js-beautify": async text => {
            const beautify = require('js-beautify');
            try { 
                return beautify.css(text, { indent_size: 4 });
            } catch {
                return text;
            }
        }
    }
};

module.exports = { beautifier };