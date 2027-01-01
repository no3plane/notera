import { ConverterFactory } from 'opencc-js/core';
import compatibility from 'opencc-js/dict/CJK_Compatibility_Ideographs';
import simplified from 'opencc-js/to/cn';

// OpenCC t2s: normalize compatibility characters before phrase and character conversion.
export const simplifyLyrics = ConverterFactory([compatibility], ...simplified);
