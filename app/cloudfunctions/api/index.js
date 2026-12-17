"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// node_modules/postgres-array/index.js
var require_postgres_array = __commonJS({
  "node_modules/postgres-array/index.js"(exports2) {
    "use strict";
    exports2.parse = function(source, transform) {
      return new ArrayParser(source, transform).parse();
    };
    var ArrayParser = class _ArrayParser {
      constructor(source, transform) {
        this.source = source;
        this.transform = transform || identity;
        this.position = 0;
        this.entries = [];
        this.recorded = [];
        this.dimension = 0;
      }
      isEof() {
        return this.position >= this.source.length;
      }
      nextCharacter() {
        var character = this.source[this.position++];
        if (character === "\\") {
          return {
            value: this.source[this.position++],
            escaped: true
          };
        }
        return {
          value: character,
          escaped: false
        };
      }
      record(character) {
        this.recorded.push(character);
      }
      newEntry(includeEmpty) {
        var entry;
        if (this.recorded.length > 0 || includeEmpty) {
          entry = this.recorded.join("");
          if (entry === "NULL" && !includeEmpty) {
            entry = null;
          }
          if (entry !== null) entry = this.transform(entry);
          this.entries.push(entry);
          this.recorded = [];
        }
      }
      consumeDimensions() {
        if (this.source[0] === "[") {
          while (!this.isEof()) {
            var char = this.nextCharacter();
            if (char.value === "=") break;
          }
        }
      }
      parse(nested) {
        var character, parser, quote;
        this.consumeDimensions();
        while (!this.isEof()) {
          character = this.nextCharacter();
          if (character.value === "{" && !quote) {
            this.dimension++;
            if (this.dimension > 1) {
              parser = new _ArrayParser(this.source.substr(this.position - 1), this.transform);
              this.entries.push(parser.parse(true));
              this.position += parser.position - 2;
            }
          } else if (character.value === "}" && !quote) {
            this.dimension--;
            if (!this.dimension) {
              this.newEntry();
              if (nested) return this.entries;
            }
          } else if (character.value === '"' && !character.escaped) {
            if (quote) this.newEntry(true);
            quote = !quote;
          } else if (character.value === "," && !quote) {
            this.newEntry();
          } else {
            this.record(character.value);
          }
        }
        if (this.dimension !== 0) {
          throw new Error("array dimension not balanced");
        }
        return this.entries;
      }
    };
    function identity(value) {
      return value;
    }
  }
});

// node_modules/pg-types/lib/arrayParser.js
var require_arrayParser = __commonJS({
  "node_modules/pg-types/lib/arrayParser.js"(exports2, module2) {
    var array = require_postgres_array();
    module2.exports = {
      create: function(source, transform) {
        return {
          parse: function() {
            return array.parse(source, transform);
          }
        };
      }
    };
  }
});

// node_modules/postgres-date/index.js
var require_postgres_date = __commonJS({
  "node_modules/postgres-date/index.js"(exports2, module2) {
    "use strict";
    var DATE_TIME = /(\d{1,})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d{1,})?.*?( BC)?$/;
    var DATE = /^(\d{1,})-(\d{2})-(\d{2})( BC)?$/;
    var TIME_ZONE = /([Z+-])(\d{2})?:?(\d{2})?:?(\d{2})?/;
    var INFINITY = /^-?infinity$/;
    module2.exports = function parseDate(isoDate) {
      if (INFINITY.test(isoDate)) {
        return Number(isoDate.replace("i", "I"));
      }
      var matches = DATE_TIME.exec(isoDate);
      if (!matches) {
        return getDate(isoDate) || null;
      }
      var isBC = !!matches[8];
      var year = parseInt(matches[1], 10);
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var hour = parseInt(matches[4], 10);
      var minute = parseInt(matches[5], 10);
      var second = parseInt(matches[6], 10);
      var ms = matches[7];
      ms = ms ? 1e3 * parseFloat(ms) : 0;
      var date;
      var offset = timeZoneOffset(isoDate);
      if (offset != null) {
        date = new Date(Date.UTC(year, month, day, hour, minute, second, ms));
        if (is0To99(year)) {
          date.setUTCFullYear(year);
        }
        if (offset !== 0) {
          date.setTime(date.getTime() - offset);
        }
      } else {
        date = new Date(year, month, day, hour, minute, second, ms);
        if (is0To99(year)) {
          date.setFullYear(year);
        }
      }
      return date;
    };
    function getDate(isoDate) {
      var matches = DATE.exec(isoDate);
      if (!matches) {
        return;
      }
      var year = parseInt(matches[1], 10);
      var isBC = !!matches[4];
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var date = new Date(year, month, day);
      if (is0To99(year)) {
        date.setFullYear(year);
      }
      return date;
    }
    function timeZoneOffset(isoDate) {
      if (isoDate.endsWith("+00")) {
        return 0;
      }
      var zone = TIME_ZONE.exec(isoDate.split(" ")[1]);
      if (!zone) return;
      var type = zone[1];
      if (type === "Z") {
        return 0;
      }
      var sign = type === "-" ? -1 : 1;
      var offset = parseInt(zone[2], 10) * 3600 + parseInt(zone[3] || 0, 10) * 60 + parseInt(zone[4] || 0, 10);
      return offset * sign * 1e3;
    }
    function bcYearToNegativeYear(year) {
      return -(year - 1);
    }
    function is0To99(num) {
      return num >= 0 && num < 100;
    }
  }
});

// node_modules/xtend/mutable.js
var require_mutable = __commonJS({
  "node_modules/xtend/mutable.js"(exports2, module2) {
    module2.exports = extend;
    var hasOwnProperty = Object.prototype.hasOwnProperty;
    function extend(target) {
      for (var i = 1; i < arguments.length; i++) {
        var source = arguments[i];
        for (var key in source) {
          if (hasOwnProperty.call(source, key)) {
            target[key] = source[key];
          }
        }
      }
      return target;
    }
  }
});

// node_modules/postgres-interval/index.js
var require_postgres_interval = __commonJS({
  "node_modules/postgres-interval/index.js"(exports2, module2) {
    "use strict";
    var extend = require_mutable();
    module2.exports = PostgresInterval;
    function PostgresInterval(raw) {
      if (!(this instanceof PostgresInterval)) {
        return new PostgresInterval(raw);
      }
      extend(this, parse(raw));
    }
    var properties = ["seconds", "minutes", "hours", "days", "months", "years"];
    PostgresInterval.prototype.toPostgres = function() {
      var filtered = properties.filter(this.hasOwnProperty, this);
      if (this.milliseconds && filtered.indexOf("seconds") < 0) {
        filtered.push("seconds");
      }
      if (filtered.length === 0) return "0";
      return filtered.map(function(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/\.?0+$/, "");
        }
        return value + " " + property;
      }, this).join(" ");
    };
    var propertiesISOEquivalent = {
      years: "Y",
      months: "M",
      days: "D",
      hours: "H",
      minutes: "M",
      seconds: "S"
    };
    var dateProperties = ["years", "months", "days"];
    var timeProperties = ["hours", "minutes", "seconds"];
    PostgresInterval.prototype.toISOString = PostgresInterval.prototype.toISO = function() {
      var datePart = dateProperties.map(buildProperty, this).join("");
      var timePart = timeProperties.map(buildProperty, this).join("");
      return "P" + datePart + "T" + timePart;
      function buildProperty(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/0+$/, "");
        }
        return value + propertiesISOEquivalent[property];
      }
    };
    var NUMBER = "([+-]?\\d+)";
    var YEAR = NUMBER + "\\s+years?";
    var MONTH = NUMBER + "\\s+mons?";
    var DAY = NUMBER + "\\s+days?";
    var TIME = "([+-])?([\\d]*):(\\d\\d):(\\d\\d)\\.?(\\d{1,6})?";
    var INTERVAL = new RegExp([YEAR, MONTH, DAY, TIME].map(function(regexString) {
      return "(" + regexString + ")?";
    }).join("\\s*"));
    var positions = {
      years: 2,
      months: 4,
      days: 6,
      hours: 9,
      minutes: 10,
      seconds: 11,
      milliseconds: 12
    };
    var negatives = ["hours", "minutes", "seconds", "milliseconds"];
    function parseMilliseconds(fraction) {
      var microseconds = fraction + "000000".slice(fraction.length);
      return parseInt(microseconds, 10) / 1e3;
    }
    function parse(interval) {
      if (!interval) return {};
      var matches = INTERVAL.exec(interval);
      var isNegative = matches[8] === "-";
      return Object.keys(positions).reduce(function(parsed, property) {
        var position = positions[property];
        var value = matches[position];
        if (!value) return parsed;
        value = property === "milliseconds" ? parseMilliseconds(value) : parseInt(value, 10);
        if (!value) return parsed;
        if (isNegative && ~negatives.indexOf(property)) {
          value *= -1;
        }
        parsed[property] = value;
        return parsed;
      }, {});
    }
  }
});

// node_modules/postgres-bytea/index.js
var require_postgres_bytea = __commonJS({
  "node_modules/postgres-bytea/index.js"(exports2, module2) {
    "use strict";
    var bufferFrom = Buffer.from || Buffer;
    module2.exports = function parseBytea(input) {
      if (/^\\x/.test(input)) {
        return bufferFrom(input.substr(2), "hex");
      }
      var output = "";
      var i = 0;
      while (i < input.length) {
        if (input[i] !== "\\") {
          output += input[i];
          ++i;
        } else {
          if (/[0-7]{3}/.test(input.substr(i + 1, 3))) {
            output += String.fromCharCode(parseInt(input.substr(i + 1, 3), 8));
            i += 4;
          } else {
            var backslashes = 1;
            while (i + backslashes < input.length && input[i + backslashes] === "\\") {
              backslashes++;
            }
            for (var k = 0; k < Math.floor(backslashes / 2); ++k) {
              output += "\\";
            }
            i += Math.floor(backslashes / 2) * 2;
          }
        }
      }
      return bufferFrom(output, "binary");
    };
  }
});

// node_modules/pg-types/lib/textParsers.js
var require_textParsers = __commonJS({
  "node_modules/pg-types/lib/textParsers.js"(exports2, module2) {
    var array = require_postgres_array();
    var arrayParser = require_arrayParser();
    var parseDate = require_postgres_date();
    var parseInterval = require_postgres_interval();
    var parseByteA = require_postgres_bytea();
    function allowNull(fn) {
      return function nullAllowed(value) {
        if (value === null) return value;
        return fn(value);
      };
    }
    function parseBool(value) {
      if (value === null) return value;
      return value === "TRUE" || value === "t" || value === "true" || value === "y" || value === "yes" || value === "on" || value === "1";
    }
    function parseBoolArray(value) {
      if (!value) return null;
      return array.parse(value, parseBool);
    }
    function parseBaseTenInt(string) {
      return parseInt(string, 10);
    }
    function parseIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(parseBaseTenInt));
    }
    function parseBigIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(function(entry) {
        return parseBigInteger(entry).trim();
      }));
    }
    var parsePointArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parsePoint(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseFloatArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseFloat(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseStringArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value);
      return p.parse();
    };
    var parseDateArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseDate(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseIntervalArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseInterval(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseByteAArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(parseByteA));
    };
    var parseInteger = function(value) {
      return parseInt(value, 10);
    };
    var parseBigInteger = function(value) {
      var valStr = String(value);
      if (/^\d+$/.test(valStr)) {
        return valStr;
      }
      return value;
    };
    var parseJsonArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(JSON.parse));
    };
    var parsePoint = function(value) {
      if (value[0] !== "(") {
        return null;
      }
      value = value.substring(1, value.length - 1).split(",");
      return {
        x: parseFloat(value[0]),
        y: parseFloat(value[1])
      };
    };
    var parseCircle = function(value) {
      if (value[0] !== "<" && value[1] !== "(") {
        return null;
      }
      var point = "(";
      var radius = "";
      var pointParsed = false;
      for (var i = 2; i < value.length - 1; i++) {
        if (!pointParsed) {
          point += value[i];
        }
        if (value[i] === ")") {
          pointParsed = true;
          continue;
        } else if (!pointParsed) {
          continue;
        }
        if (value[i] === ",") {
          continue;
        }
        radius += value[i];
      }
      var result = parsePoint(point);
      result.radius = parseFloat(radius);
      return result;
    };
    var init = function(register) {
      register(20, parseBigInteger);
      register(21, parseInteger);
      register(23, parseInteger);
      register(26, parseInteger);
      register(700, parseFloat);
      register(701, parseFloat);
      register(16, parseBool);
      register(1082, parseDate);
      register(1114, parseDate);
      register(1184, parseDate);
      register(600, parsePoint);
      register(651, parseStringArray);
      register(718, parseCircle);
      register(1e3, parseBoolArray);
      register(1001, parseByteAArray);
      register(1005, parseIntegerArray);
      register(1007, parseIntegerArray);
      register(1028, parseIntegerArray);
      register(1016, parseBigIntegerArray);
      register(1017, parsePointArray);
      register(1021, parseFloatArray);
      register(1022, parseFloatArray);
      register(1231, parseFloatArray);
      register(1014, parseStringArray);
      register(1015, parseStringArray);
      register(1008, parseStringArray);
      register(1009, parseStringArray);
      register(1040, parseStringArray);
      register(1041, parseStringArray);
      register(1115, parseDateArray);
      register(1182, parseDateArray);
      register(1185, parseDateArray);
      register(1186, parseInterval);
      register(1187, parseIntervalArray);
      register(17, parseByteA);
      register(114, JSON.parse.bind(JSON));
      register(3802, JSON.parse.bind(JSON));
      register(199, parseJsonArray);
      register(3807, parseJsonArray);
      register(3907, parseStringArray);
      register(2951, parseStringArray);
      register(791, parseStringArray);
      register(1183, parseStringArray);
      register(1270, parseStringArray);
    };
    module2.exports = {
      init
    };
  }
});

// node_modules/pg-int8/index.js
var require_pg_int8 = __commonJS({
  "node_modules/pg-int8/index.js"(exports2, module2) {
    "use strict";
    var BASE3 = 1e6;
    function readInt8(buffer) {
      var high = buffer.readInt32BE(0);
      var low = buffer.readUInt32BE(4);
      var sign = "";
      if (high < 0) {
        high = ~high + (low === 0);
        low = ~low + 1 >>> 0;
        sign = "-";
      }
      var result = "";
      var carry;
      var t;
      var digits;
      var pad;
      var l;
      var i;
      {
        carry = high % BASE3;
        high = high / BASE3 >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE3 >>> 0;
        digits = "" + (t - BASE3 * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE3;
        high = high / BASE3 >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE3 >>> 0;
        digits = "" + (t - BASE3 * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE3;
        high = high / BASE3 >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE3 >>> 0;
        digits = "" + (t - BASE3 * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE3;
        t = 4294967296 * carry + low;
        digits = "" + t % BASE3;
        return sign + digits + result;
      }
    }
    module2.exports = readInt8;
  }
});

// node_modules/pg-types/lib/binaryParsers.js
var require_binaryParsers = __commonJS({
  "node_modules/pg-types/lib/binaryParsers.js"(exports2, module2) {
    var parseInt64 = require_pg_int8();
    var parseBits = function(data, bits, offset, invert, callback) {
      offset = offset || 0;
      invert = invert || false;
      callback = callback || function(lastValue, newValue, bits2) {
        return lastValue * Math.pow(2, bits2) + newValue;
      };
      var offsetBytes = offset >> 3;
      var inv = function(value) {
        if (invert) {
          return ~value & 255;
        }
        return value;
      };
      var mask = 255;
      var firstBits = 8 - offset % 8;
      if (bits < firstBits) {
        mask = 255 << 8 - bits & 255;
        firstBits = bits;
      }
      if (offset) {
        mask = mask >> offset % 8;
      }
      var result = 0;
      if (offset % 8 + bits >= 8) {
        result = callback(0, inv(data[offsetBytes]) & mask, firstBits);
      }
      var bytes = bits + offset >> 3;
      for (var i = offsetBytes + 1; i < bytes; i++) {
        result = callback(result, inv(data[i]), 8);
      }
      var lastBits = (bits + offset) % 8;
      if (lastBits > 0) {
        result = callback(result, inv(data[bytes]) >> 8 - lastBits, lastBits);
      }
      return result;
    };
    var parseFloatFromBits = function(data, precisionBits, exponentBits) {
      var bias = Math.pow(2, exponentBits - 1) - 1;
      var sign = parseBits(data, 1);
      var exponent = parseBits(data, exponentBits, 1);
      if (exponent === 0) {
        return 0;
      }
      var precisionBitsCounter = 1;
      var parsePrecisionBits = function(lastValue, newValue, bits) {
        if (lastValue === 0) {
          lastValue = 1;
        }
        for (var i = 1; i <= bits; i++) {
          precisionBitsCounter /= 2;
          if ((newValue & 1 << bits - i) > 0) {
            lastValue += precisionBitsCounter;
          }
        }
        return lastValue;
      };
      var mantissa = parseBits(data, precisionBits, exponentBits + 1, false, parsePrecisionBits);
      if (exponent == Math.pow(2, exponentBits + 1) - 1) {
        if (mantissa === 0) {
          return sign === 0 ? Infinity : -Infinity;
        }
        return NaN;
      }
      return (sign === 0 ? 1 : -1) * Math.pow(2, exponent - bias) * mantissa;
    };
    var parseInt16 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 15, 1, true) + 1);
      }
      return parseBits(value, 15, 1);
    };
    var parseInt32 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 31, 1, true) + 1);
      }
      return parseBits(value, 31, 1);
    };
    var parseFloat32 = function(value) {
      return parseFloatFromBits(value, 23, 8);
    };
    var parseFloat64 = function(value) {
      return parseFloatFromBits(value, 52, 11);
    };
    var parseNumeric = function(value) {
      var sign = parseBits(value, 16, 32);
      if (sign == 49152) {
        return NaN;
      }
      var weight = Math.pow(1e4, parseBits(value, 16, 16));
      var result = 0;
      var digits = [];
      var ndigits = parseBits(value, 16);
      for (var i = 0; i < ndigits; i++) {
        result += parseBits(value, 16, 64 + 16 * i) * weight;
        weight /= 1e4;
      }
      var scale = Math.pow(10, parseBits(value, 16, 48));
      return (sign === 0 ? 1 : -1) * Math.round(result * scale) / scale;
    };
    var parseDate = function(isUTC, value) {
      var sign = parseBits(value, 1);
      var rawValue = parseBits(value, 63, 1);
      var result = new Date((sign === 0 ? 1 : -1) * rawValue / 1e3 + 9466848e5);
      if (!isUTC) {
        result.setTime(result.getTime() + result.getTimezoneOffset() * 6e4);
      }
      result.usec = rawValue % 1e3;
      result.getMicroSeconds = function() {
        return this.usec;
      };
      result.setMicroSeconds = function(value2) {
        this.usec = value2;
      };
      result.getUTCMicroSeconds = function() {
        return this.usec;
      };
      return result;
    };
    var parseArray = function(value) {
      var dim = parseBits(value, 32);
      var flags = parseBits(value, 32, 32);
      var elementType = parseBits(value, 32, 64);
      var offset = 96;
      var dims = [];
      for (var i = 0; i < dim; i++) {
        dims[i] = parseBits(value, 32, offset);
        offset += 32;
        offset += 32;
      }
      var parseElement = function(elementType2) {
        var length = parseBits(value, 32, offset);
        offset += 32;
        if (length == 4294967295) {
          return null;
        }
        var result;
        if (elementType2 == 23 || elementType2 == 20) {
          result = parseBits(value, length * 8, offset);
          offset += length * 8;
          return result;
        } else if (elementType2 == 25) {
          result = value.toString(this.encoding, offset >> 3, (offset += length << 3) >> 3);
          return result;
        } else {
          console.log("ERROR: ElementType not implemented: " + elementType2);
        }
      };
      var parse = function(dimension, elementType2) {
        var array = [];
        var i2;
        if (dimension.length > 1) {
          var count = dimension.shift();
          for (i2 = 0; i2 < count; i2++) {
            array[i2] = parse(dimension, elementType2);
          }
          dimension.unshift(count);
        } else {
          for (i2 = 0; i2 < dimension[0]; i2++) {
            array[i2] = parseElement(elementType2);
          }
        }
        return array;
      };
      return parse(dims, elementType);
    };
    var parseText = function(value) {
      return value.toString("utf8");
    };
    var parseBool = function(value) {
      if (value === null) return null;
      return parseBits(value, 8) > 0;
    };
    var init = function(register) {
      register(20, parseInt64);
      register(21, parseInt16);
      register(23, parseInt32);
      register(26, parseInt32);
      register(1700, parseNumeric);
      register(700, parseFloat32);
      register(701, parseFloat64);
      register(16, parseBool);
      register(1114, parseDate.bind(null, false));
      register(1184, parseDate.bind(null, true));
      register(1e3, parseArray);
      register(1007, parseArray);
      register(1016, parseArray);
      register(1008, parseArray);
      register(1009, parseArray);
      register(25, parseText);
    };
    module2.exports = {
      init
    };
  }
});

// node_modules/pg-types/lib/builtins.js
var require_builtins = __commonJS({
  "node_modules/pg-types/lib/builtins.js"(exports2, module2) {
    module2.exports = {
      BOOL: 16,
      BYTEA: 17,
      CHAR: 18,
      INT8: 20,
      INT2: 21,
      INT4: 23,
      REGPROC: 24,
      TEXT: 25,
      OID: 26,
      TID: 27,
      XID: 28,
      CID: 29,
      JSON: 114,
      XML: 142,
      PG_NODE_TREE: 194,
      SMGR: 210,
      PATH: 602,
      POLYGON: 604,
      CIDR: 650,
      FLOAT4: 700,
      FLOAT8: 701,
      ABSTIME: 702,
      RELTIME: 703,
      TINTERVAL: 704,
      CIRCLE: 718,
      MACADDR8: 774,
      MONEY: 790,
      MACADDR: 829,
      INET: 869,
      ACLITEM: 1033,
      BPCHAR: 1042,
      VARCHAR: 1043,
      DATE: 1082,
      TIME: 1083,
      TIMESTAMP: 1114,
      TIMESTAMPTZ: 1184,
      INTERVAL: 1186,
      TIMETZ: 1266,
      BIT: 1560,
      VARBIT: 1562,
      NUMERIC: 1700,
      REFCURSOR: 1790,
      REGPROCEDURE: 2202,
      REGOPER: 2203,
      REGOPERATOR: 2204,
      REGCLASS: 2205,
      REGTYPE: 2206,
      UUID: 2950,
      TXID_SNAPSHOT: 2970,
      PG_LSN: 3220,
      PG_NDISTINCT: 3361,
      PG_DEPENDENCIES: 3402,
      TSVECTOR: 3614,
      TSQUERY: 3615,
      GTSVECTOR: 3642,
      REGCONFIG: 3734,
      REGDICTIONARY: 3769,
      JSONB: 3802,
      REGNAMESPACE: 4089,
      REGROLE: 4096
    };
  }
});

// node_modules/pg-types/index.js
var require_pg_types = __commonJS({
  "node_modules/pg-types/index.js"(exports2) {
    var textParsers = require_textParsers();
    var binaryParsers = require_binaryParsers();
    var arrayParser = require_arrayParser();
    var builtinTypes = require_builtins();
    exports2.getTypeParser = getTypeParser;
    exports2.setTypeParser = setTypeParser;
    exports2.arrayParser = arrayParser;
    exports2.builtins = builtinTypes;
    var typeParsers = {
      text: {},
      binary: {}
    };
    function noParse(val) {
      return String(val);
    }
    function getTypeParser(oid, format) {
      format = format || "text";
      if (!typeParsers[format]) {
        return noParse;
      }
      return typeParsers[format][oid] || noParse;
    }
    function setTypeParser(oid, format, parseFn) {
      if (typeof format == "function") {
        parseFn = format;
        format = "text";
      }
      typeParsers[format][oid] = parseFn;
    }
    textParsers.init(function(oid, converter) {
      typeParsers.text[oid] = converter;
    });
    binaryParsers.init(function(oid, converter) {
      typeParsers.binary[oid] = converter;
    });
  }
});

// node_modules/pg/lib/defaults.js
var require_defaults = __commonJS({
  "node_modules/pg/lib/defaults.js"(exports2, module2) {
    "use strict";
    var user;
    try {
      user = process.platform === "win32" ? process.env.USERNAME : process.env.USER;
    } catch {
    }
    module2.exports = {
      // database host. defaults to localhost
      host: "localhost",
      // database user's name
      user,
      // name of database to connect
      database: void 0,
      // database user's password
      password: null,
      // a Postgres connection string to be used instead of setting individual connection items
      // NOTE:  Setting this value will cause it to override any other value (such as database or user) defined
      // in the defaults object.
      connectionString: void 0,
      // database port
      port: 5432,
      // number of rows to return at a time from a prepared statement's
      // portal. 0 will return all rows at once
      rows: 0,
      // binary result mode
      binary: false,
      // Connection pool options - see https://github.com/brianc/node-pg-pool
      // number of connections to use in connection pool
      // 0 will disable connection pooling
      max: 10,
      // max milliseconds a client can go unused before it is removed
      // from the pool and destroyed
      idleTimeoutMillis: 3e4,
      client_encoding: "",
      ssl: false,
      // SSL negotiation style: 'postgres' (traditional SSLRequest) or 'direct'
      sslnegotiation: void 0,
      application_name: void 0,
      fallback_application_name: void 0,
      options: void 0,
      parseInputDatesAsUTC: false,
      // max milliseconds any query using this connection will execute for before timing out in error.
      // false=unlimited
      statement_timeout: false,
      // Abort any statement that waits longer than the specified duration in milliseconds while attempting to acquire a lock.
      // false=unlimited
      lock_timeout: false,
      // Terminate any session with an open transaction that has been idle for longer than the specified duration in milliseconds
      // false=unlimited
      idle_in_transaction_session_timeout: false,
      // max milliseconds to wait for query to complete (client side)
      query_timeout: false,
      connect_timeout: 0,
      keepalives: 1,
      keepalives_idle: 0
    };
    var pgTypes = require_pg_types();
    var parseBigInteger = pgTypes.getTypeParser(20, "text");
    var parseBigIntegerArray = pgTypes.getTypeParser(1016, "text");
    module2.exports.__defineSetter__("parseInt8", function(val) {
      pgTypes.setTypeParser(20, "text", val ? pgTypes.getTypeParser(23, "text") : parseBigInteger);
      pgTypes.setTypeParser(1016, "text", val ? pgTypes.getTypeParser(1007, "text") : parseBigIntegerArray);
    });
  }
});

// node_modules/pg/lib/utils.js
var require_utils = __commonJS({
  "node_modules/pg/lib/utils.js"(exports2, module2) {
    "use strict";
    var defaults2 = require_defaults();
    var nodeUtils = require("util");
    var { isDate: isDate2 } = require("util/types");
    var invalidDateDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Sending an invalid date to Postgres is deprecated and will throw an error in the next major version of pg. Ensure any Date object passed as a query parameter is valid.",
      "PG_INVALID_DATE"
    );
    function escapeElement(elementRepresentation) {
      const escaped = elementRepresentation.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return '"' + escaped + '"';
    }
    function arrayString(val) {
      let result = "{";
      for (let i = 0; i < val.length; i++) {
        if (i > 0) {
          result += ",";
        }
        let item = val[i];
        if (item == null) {
          result += "NULL";
        } else if (Array.isArray(item)) {
          result += arrayString(item);
        } else if (ArrayBuffer.isView(item)) {
          if (!(item instanceof Buffer)) {
            item = Buffer.from(item.buffer, item.byteOffset, item.byteLength);
          }
          result += "\\\\x" + item.toString("hex");
        } else {
          result += escapeElement(prepareValue(item));
        }
      }
      result += "}";
      return result;
    }
    var prepareValue = function(val, seen) {
      if (val == null) {
        return null;
      }
      if (typeof val === "object") {
        if (val instanceof Buffer) {
          return val;
        }
        if (ArrayBuffer.isView(val)) {
          return Buffer.from(val.buffer, val.byteOffset, val.byteLength);
        }
        if (isDate2(val)) {
          if (isNaN(val.getTime())) {
            invalidDateDeprecationNotice();
          }
          if (defaults2.parseInputDatesAsUTC) {
            return dateToStringUTC(val);
          } else {
            return dateToString(val);
          }
        }
        if (Array.isArray(val)) {
          return arrayString(val);
        }
        return prepareObject(val, seen);
      }
      return val.toString();
    };
    function prepareObject(val, seen) {
      if (val && typeof val.toPostgres === "function") {
        seen = seen || [];
        if (seen.indexOf(val) !== -1) {
          throw new Error('circular reference detected while preparing "' + val + '" for query');
        }
        seen.push(val);
        return prepareValue(val.toPostgres(prepareValue), seen);
      }
      return JSON.stringify(val);
    }
    function dateToString(date) {
      let offset = -date.getTimezoneOffset();
      let year = date.getFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0") + "T" + String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0") + ":" + String(date.getSeconds()).padStart(2, "0") + "." + String(date.getMilliseconds()).padStart(3, "0");
      if (offset < 0) {
        ret += "-";
        offset *= -1;
      } else {
        ret += "+";
      }
      ret += String(Math.floor(offset / 60)).padStart(2, "0") + ":" + String(offset % 60).padStart(2, "0");
      if (isBCYear) ret += " BC";
      return ret;
    }
    function dateToStringUTC(date) {
      let year = date.getUTCFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getUTCMonth() + 1).padStart(2, "0") + "-" + String(date.getUTCDate()).padStart(2, "0") + "T" + String(date.getUTCHours()).padStart(2, "0") + ":" + String(date.getUTCMinutes()).padStart(2, "0") + ":" + String(date.getUTCSeconds()).padStart(2, "0") + "." + String(date.getUTCMilliseconds()).padStart(3, "0");
      ret += "+00:00";
      if (isBCYear) ret += " BC";
      return ret;
    }
    function normalizeQueryConfig(config, values, callback) {
      config = typeof config === "string" ? { text: config } : cloneQueryConfig(config);
      if (values) {
        if (typeof values === "function") {
          config.callback = values;
        } else {
          config.values = values;
        }
      }
      if (callback) {
        config.callback = callback;
      }
      return config;
    }
    function cloneQueryConfig(config) {
      if (config == null) {
        return config;
      }
      return Object.defineProperties(Object.create(Object.getPrototypeOf(config)), Object.getOwnPropertyDescriptors(config));
    }
    var escapeIdentifier2 = function(str) {
      return '"' + str.replace(/"/g, '""') + '"';
    };
    var escapeLiteral2 = function(str) {
      let hasBackslash = false;
      let escaped = "'";
      if (str == null) {
        return "''";
      }
      if (typeof str !== "string") {
        return "''";
      }
      for (let i = 0; i < str.length; i++) {
        const c = str[i];
        if (c === "'") {
          escaped += c + c;
        } else if (c === "\\") {
          escaped += c + c;
          hasBackslash = true;
        } else {
          escaped += c;
        }
      }
      escaped += "'";
      if (hasBackslash === true) {
        escaped = " E" + escaped;
      }
      return escaped;
    };
    module2.exports = {
      prepareValue: function prepareValueWrapper(value) {
        return prepareValue(value);
      },
      normalizeQueryConfig,
      escapeIdentifier: escapeIdentifier2,
      escapeLiteral: escapeLiteral2
    };
  }
});

// node_modules/pg/lib/crypto/utils.js
var require_utils2 = __commonJS({
  "node_modules/pg/lib/crypto/utils.js"(exports2, module2) {
    var nodeCrypto = require("crypto");
    module2.exports = {
      postgresMd5PasswordHash,
      randomBytes,
      deriveKey,
      sha256,
      hashByName,
      hmacSha256,
      md5
    };
    var webCrypto = nodeCrypto.webcrypto || globalThis.crypto;
    var subtleCrypto = webCrypto.subtle;
    var textEncoder = new TextEncoder();
    function randomBytes(length) {
      return webCrypto.getRandomValues(Buffer.alloc(length));
    }
    async function md5(string) {
      try {
        return nodeCrypto.createHash("md5").update(string, "utf-8").digest("hex");
      } catch (e) {
        const data = typeof string === "string" ? textEncoder.encode(string) : string;
        const hash = await subtleCrypto.digest("MD5", data);
        return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    }
    async function postgresMd5PasswordHash(user, password, salt) {
      const inner = await md5(password + user);
      const outer = await md5(Buffer.concat([Buffer.from(inner), salt]));
      return "md5" + outer;
    }
    async function sha256(text) {
      return await subtleCrypto.digest("SHA-256", text);
    }
    async function hashByName(hashName, text) {
      return await subtleCrypto.digest(hashName, text);
    }
    async function hmacSha256(keyBuffer, msg) {
      const key = await subtleCrypto.importKey("raw", keyBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      return await subtleCrypto.sign("HMAC", key, textEncoder.encode(msg));
    }
    async function deriveKey(password, salt, iterations) {
      const key = await subtleCrypto.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveBits"]);
      const params = { name: "PBKDF2", hash: "SHA-256", salt, iterations };
      return await subtleCrypto.deriveBits(params, key, 32 * 8, ["deriveBits"]);
    }
  }
});

// node_modules/pg/lib/crypto/cert-signatures.js
var require_cert_signatures = __commonJS({
  "node_modules/pg/lib/crypto/cert-signatures.js"(exports2, module2) {
    function x509Error(msg, cert) {
      return new Error("SASL channel binding: " + msg + " when parsing public certificate " + cert.toString("base64"));
    }
    function readASN1Length(data, index) {
      let length = data[index++];
      if (length < 128) return { length, index };
      const lengthBytes = length & 127;
      if (lengthBytes > 4) throw x509Error("bad length", data);
      length = 0;
      for (let i = 0; i < lengthBytes; i++) {
        length = length << 8 | data[index++];
      }
      return { length, index };
    }
    function readASN1OID(data, index) {
      if (data[index++] !== 6) throw x509Error("non-OID data", data);
      const { length: OIDLength, index: indexAfterOIDLength } = readASN1Length(data, index);
      index = indexAfterOIDLength;
      const lastIndex = index + OIDLength;
      const byte1 = data[index++];
      let oid = (byte1 / 40 >> 0) + "." + byte1 % 40;
      while (index < lastIndex) {
        let value = 0;
        while (index < lastIndex) {
          const nextByte = data[index++];
          value = value << 7 | nextByte & 127;
          if (nextByte < 128) break;
        }
        oid += "." + value;
      }
      return { oid, index };
    }
    function expectASN1Seq(data, index) {
      if (data[index++] !== 48) throw x509Error("non-sequence data", data);
      return readASN1Length(data, index);
    }
    function signatureAlgorithmHashFromCertificate(data, index) {
      if (index === void 0) index = 0;
      index = expectASN1Seq(data, index).index;
      const { length: certInfoLength, index: indexAfterCertInfoLength } = expectASN1Seq(data, index);
      index = indexAfterCertInfoLength + certInfoLength;
      index = expectASN1Seq(data, index).index;
      const { oid, index: indexAfterOID } = readASN1OID(data, index);
      switch (oid) {
        // RSA
        case "1.2.840.113549.1.1.4":
          return "MD5";
        case "1.2.840.113549.1.1.5":
          return "SHA-1";
        case "1.2.840.113549.1.1.11":
          return "SHA-256";
        case "1.2.840.113549.1.1.12":
          return "SHA-384";
        case "1.2.840.113549.1.1.13":
          return "SHA-512";
        case "1.2.840.113549.1.1.14":
          return "SHA-224";
        case "1.2.840.113549.1.1.15":
          return "SHA512-224";
        case "1.2.840.113549.1.1.16":
          return "SHA512-256";
        // ECDSA
        case "1.2.840.10045.4.1":
          return "SHA-1";
        case "1.2.840.10045.4.3.1":
          return "SHA-224";
        case "1.2.840.10045.4.3.2":
          return "SHA-256";
        case "1.2.840.10045.4.3.3":
          return "SHA-384";
        case "1.2.840.10045.4.3.4":
          return "SHA-512";
        // RSASSA-PSS: hash is indicated separately
        case "1.2.840.113549.1.1.10": {
          index = indexAfterOID;
          index = expectASN1Seq(data, index).index;
          if (data[index++] !== 160) throw x509Error("non-tag data", data);
          index = readASN1Length(data, index).index;
          index = expectASN1Seq(data, index).index;
          const { oid: hashOID } = readASN1OID(data, index);
          switch (hashOID) {
            // standalone hash OIDs
            case "1.2.840.113549.2.5":
              return "MD5";
            case "1.3.14.3.2.26":
              return "SHA-1";
            case "2.16.840.1.101.3.4.2.1":
              return "SHA-256";
            case "2.16.840.1.101.3.4.2.2":
              return "SHA-384";
            case "2.16.840.1.101.3.4.2.3":
              return "SHA-512";
          }
          throw x509Error("unknown hash OID " + hashOID, data);
        }
        // Ed25519 -- see https://github.com/openssl/openssl/issues/15477
        case "1.3.101.110":
        case "1.3.101.112":
          return "SHA-512";
        // Ed448 -- still not in pg 17.2 (if supported, digest would be SHAKE256 x 64 bytes)
        case "1.3.101.111":
        case "1.3.101.113":
          throw x509Error("Ed448 certificate channel binding is not currently supported by Postgres");
      }
      throw x509Error("unknown OID " + oid, data);
    }
    module2.exports = { signatureAlgorithmHashFromCertificate };
  }
});

// node_modules/pg/lib/crypto/sasl.js
var require_sasl = __commonJS({
  "node_modules/pg/lib/crypto/sasl.js"(exports2, module2) {
    "use strict";
    var crypto = require_utils2();
    var { signatureAlgorithmHashFromCertificate } = require_cert_signatures();
    function saslprep(password) {
      const nonAsciiSpace = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]/g;
      const mappedToNothing = /[\u00AD\u034F\u1806\u180B\u180C\u180D\u200C\u200D\u2060\uFE00-\uFE0F\uFEFF]/g;
      return password.replace(nonAsciiSpace, " ").replace(mappedToNothing, "").normalize("NFKC");
    }
    var DEFAULT_MAX_SCRAM_ITERATIONS = 1e5;
    function startSession(mechanisms, stream, scramMaxIterations = DEFAULT_MAX_SCRAM_ITERATIONS) {
      const candidates = ["SCRAM-SHA-256"];
      if (stream) candidates.unshift("SCRAM-SHA-256-PLUS");
      const mechanism = candidates.find((candidate) => mechanisms.includes(candidate));
      if (!mechanism) {
        throw new Error("SASL: Only mechanism(s) " + candidates.join(" and ") + " are supported");
      }
      if (mechanism === "SCRAM-SHA-256-PLUS" && typeof stream.getPeerCertificate !== "function") {
        throw new Error("SASL: Mechanism SCRAM-SHA-256-PLUS requires a certificate");
      }
      const clientNonce = crypto.randomBytes(18).toString("base64");
      const gs2Header = mechanism === "SCRAM-SHA-256-PLUS" ? "p=tls-server-end-point" : stream ? "y" : "n";
      return {
        mechanism,
        clientNonce,
        response: gs2Header + ",,n=*,r=" + clientNonce,
        message: "SASLInitialResponse",
        scramMaxIterations
      };
    }
    async function continueSession(session, password, serverData, stream) {
      if (session.message !== "SASLInitialResponse") {
        throw new Error("SASL: Last message was not SASLInitialResponse");
      }
      if (typeof password !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string");
      }
      if (password === "") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a non-empty string");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: serverData must be a string");
      }
      const sv = parseServerFirstMessage(serverData);
      if (!sv.nonce.startsWith(session.clientNonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce does not start with client nonce");
      } else if (sv.nonce.length === session.clientNonce.length) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce is too short");
      }
      const scramMaxIterations = typeof session.scramMaxIterations === "number" ? session.scramMaxIterations : DEFAULT_MAX_SCRAM_ITERATIONS;
      if (scramMaxIterations !== 0 && sv.iteration > scramMaxIterations) {
        throw new Error(
          "SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration count " + sv.iteration + " exceeds scramMaxIterations of " + scramMaxIterations
        );
      }
      const clientFirstMessageBare = "n=*,r=" + session.clientNonce;
      const serverFirstMessage = "r=" + sv.nonce + ",s=" + sv.salt + ",i=" + sv.iteration;
      let channelBinding = stream ? "eSws" : "biws";
      if (session.mechanism === "SCRAM-SHA-256-PLUS") {
        const peerCert = stream.getPeerCertificate().raw;
        let hashName = signatureAlgorithmHashFromCertificate(peerCert);
        if (hashName === "MD5" || hashName === "SHA-1") hashName = "SHA-256";
        const certHash = await crypto.hashByName(hashName, peerCert);
        const bindingData = Buffer.concat([Buffer.from("p=tls-server-end-point,,"), Buffer.from(certHash)]);
        channelBinding = bindingData.toString("base64");
      }
      const clientFinalMessageWithoutProof = "c=" + channelBinding + ",r=" + sv.nonce;
      const authMessage = clientFirstMessageBare + "," + serverFirstMessage + "," + clientFinalMessageWithoutProof;
      const saltBytes = Buffer.from(sv.salt, "base64");
      const saltedPassword = await crypto.deriveKey(saslprep(password), saltBytes, sv.iteration);
      const clientKey = await crypto.hmacSha256(saltedPassword, "Client Key");
      const storedKey = await crypto.sha256(clientKey);
      const clientSignature = await crypto.hmacSha256(storedKey, authMessage);
      const clientProof = xorBuffers(Buffer.from(clientKey), Buffer.from(clientSignature)).toString("base64");
      const serverKey = await crypto.hmacSha256(saltedPassword, "Server Key");
      const serverSignatureBytes = await crypto.hmacSha256(serverKey, authMessage);
      session.message = "SASLResponse";
      session.serverSignature = Buffer.from(serverSignatureBytes).toString("base64");
      session.response = clientFinalMessageWithoutProof + ",p=" + clientProof;
    }
    function finalizeSession(session, serverData) {
      if (session.message !== "SASLResponse") {
        throw new Error("SASL: Last message was not SASLResponse");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: serverData must be a string");
      }
      const { serverSignature } = parseServerFinalMessage(serverData);
      if (serverSignature !== session.serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature does not match");
      }
    }
    function isPrintableChars(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: text must be a string");
      }
      return text.split("").map((_, i) => text.charCodeAt(i)).every((c) => c >= 33 && c <= 43 || c >= 45 && c <= 126);
    }
    function isBase64(text) {
      return /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(text);
    }
    function parseAttributePairs(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: attribute pairs text must be a string");
      }
      return new Map(
        text.split(",").map((attrValue) => {
          if (!/^.=/.test(attrValue)) {
            throw new Error("SASL: Invalid attribute pair entry");
          }
          const name = attrValue[0];
          const value = attrValue.substring(2);
          return [name, value];
        })
      );
    }
    function parseServerFirstMessage(data) {
      const attrPairs = parseAttributePairs(data);
      const nonce = attrPairs.get("r");
      if (!nonce) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce missing");
      } else if (!isPrintableChars(nonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce must only contain printable characters");
      }
      const salt = attrPairs.get("s");
      if (!salt) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt missing");
      } else if (!isBase64(salt)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt must be base64");
      }
      const iterationText = attrPairs.get("i");
      if (!iterationText) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration missing");
      } else if (!/^[1-9][0-9]*$/.test(iterationText)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: invalid iteration count");
      }
      const iteration = parseInt(iterationText, 10);
      return {
        nonce,
        salt,
        iteration
      };
    }
    function parseServerFinalMessage(serverData) {
      const attrPairs = parseAttributePairs(serverData);
      const error = attrPairs.get("e");
      const serverSignature = attrPairs.get("v");
      if (error) {
        throw new Error(`SASL: SCRAM-SERVER-FINAL-MESSAGE: server returned error: "${error}"`);
      }
      if (!serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature is missing");
      } else if (!isBase64(serverSignature)) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature must be base64");
      }
      return {
        serverSignature
      };
    }
    function xorBuffers(a, b) {
      if (!Buffer.isBuffer(a)) {
        throw new TypeError("first argument must be a Buffer");
      }
      if (!Buffer.isBuffer(b)) {
        throw new TypeError("second argument must be a Buffer");
      }
      if (a.length !== b.length) {
        throw new Error("Buffer lengths must match");
      }
      if (a.length === 0) {
        throw new Error("Buffers cannot be empty");
      }
      return Buffer.from(a.map((_, i) => a[i] ^ b[i]));
    }
    module2.exports = {
      startSession,
      continueSession,
      finalizeSession,
      DEFAULT_MAX_SCRAM_ITERATIONS
    };
  }
});

// node_modules/pg/lib/type-overrides.js
var require_type_overrides = __commonJS({
  "node_modules/pg/lib/type-overrides.js"(exports2, module2) {
    "use strict";
    var types2 = require_pg_types();
    function TypeOverrides2(userTypes) {
      this._types = userTypes || types2;
      this.text = {};
      this.binary = {};
    }
    TypeOverrides2.prototype.getOverrides = function(format) {
      switch (format) {
        case "text":
          return this.text;
        case "binary":
          return this.binary;
        default:
          return {};
      }
    };
    TypeOverrides2.prototype.setTypeParser = function(oid, format, parseFn) {
      if (typeof format === "function") {
        parseFn = format;
        format = "text";
      }
      this.getOverrides(format)[oid] = parseFn;
    };
    TypeOverrides2.prototype.getTypeParser = function(oid, format) {
      format = format || "text";
      return this.getOverrides(format)[oid] || this._types.getTypeParser(oid, format);
    };
    module2.exports = TypeOverrides2;
  }
});

// node_modules/pg-connection-string/index.js
var require_pg_connection_string = __commonJS({
  "node_modules/pg-connection-string/index.js"(exports2, module2) {
    "use strict";
    function parse(str, options = {}) {
      if (str.charAt(0) === "/") {
        const config2 = str.split(" ");
        return { host: config2[0], database: config2[1] };
      }
      const config = /* @__PURE__ */ Object.create(null);
      let result;
      let dummyHost = false;
      if (/ |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(str)) {
        str = encodeURI(str).replace(/%25(\d\d)/g, "%$1");
      }
      try {
        try {
          result = new URL(str, "postgres://base");
        } catch (e) {
          result = new URL(str.replace("@/", "@___DUMMY___/"), "postgres://base");
          dummyHost = true;
        }
      } catch (err2) {
        err2.input && (err2.input = "*****REDACTED*****");
        throw err2;
      }
      for (const entry of result.searchParams.entries()) {
        config[entry[0]] = entry[1];
      }
      config.user = config.user || decodeURIComponent(result.username);
      config.password = config.password || decodeURIComponent(result.password);
      if (result.protocol == "socket:") {
        config.host = decodeURI(result.pathname);
        config.database = result.searchParams.get("db");
        config.client_encoding = result.searchParams.get("encoding");
        return config;
      }
      const hostname = (dummyHost ? "" : result.hostname).replace(/^\[(.+)\]$/, "$1");
      if (!config.host) {
        config.host = decodeURIComponent(hostname);
      } else if (hostname && /^%2f/i.test(hostname)) {
        result.pathname = hostname + result.pathname;
      }
      if (!config.port) {
        config.port = result.port;
      }
      const pathname = result.pathname.slice(1) || null;
      config.database = pathname ? decodeURI(pathname) : null;
      if (config.ssl === "true" || config.ssl === "1") {
        config.ssl = true;
      }
      if (config.ssl === "0") {
        config.ssl = false;
      }
      if (config.sslcert || config.sslkey || config.sslrootcert || config.sslmode) {
        config.ssl = {};
      }
      if (config.sslnegotiation === "direct" && config.ssl === void 0) {
        config.ssl = true;
      }
      const fs2 = config.sslcert || config.sslkey || config.sslrootcert ? require("fs") : null;
      if (config.sslcert) {
        config.ssl.cert = fs2.readFileSync(config.sslcert).toString();
      }
      if (config.sslkey) {
        config.ssl.key = fs2.readFileSync(config.sslkey).toString();
      }
      if (config.sslrootcert) {
        config.ssl.ca = fs2.readFileSync(config.sslrootcert).toString();
      }
      if (options.useLibpqCompat && config.uselibpqcompat) {
        throw new Error("Both useLibpqCompat and uselibpqcompat are set. Please use only one of them.");
      }
      if (config.uselibpqcompat === "true" || options.useLibpqCompat) {
        switch (config.sslmode) {
          case "disable": {
            config.ssl = false;
            break;
          }
          case "prefer": {
            config.ssl.rejectUnauthorized = false;
            break;
          }
          case "require": {
            if (config.sslrootcert) {
              config.ssl.checkServerIdentity = function() {
              };
            } else {
              config.ssl.rejectUnauthorized = false;
            }
            break;
          }
          case "verify-ca": {
            if (!config.ssl.ca) {
              throw new Error(
                "SECURITY WARNING: Using sslmode=verify-ca requires specifying a CA with sslrootcert. If a public CA is used, verify-ca allows connections to a server that somebody else may have registered with the CA, making you vulnerable to Man-in-the-Middle attacks. Either specify a custom CA certificate with sslrootcert parameter or use sslmode=verify-full for proper security."
              );
            }
            config.ssl.checkServerIdentity = function() {
            };
            break;
          }
          case "verify-full": {
            break;
          }
        }
      } else {
        switch (config.sslmode) {
          case "disable": {
            config.ssl = false;
            break;
          }
          case "prefer":
          case "require":
          case "verify-ca":
          case "verify-full": {
            if (config.sslmode !== "verify-full") {
              deprecatedSslModeWarning(config.sslmode);
            }
            break;
          }
          case "no-verify": {
            config.ssl.rejectUnauthorized = false;
            break;
          }
        }
      }
      return config;
    }
    function toConnectionOptions(sslConfig) {
      const connectionOptions = Object.entries(sslConfig).reduce((c, [key, value]) => {
        if (value !== void 0 && value !== null) {
          c[key] = value;
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return connectionOptions;
    }
    function toClientConfig(config) {
      const poolConfig = Object.entries(config).reduce((c, [key, value]) => {
        if (key === "ssl") {
          const sslConfig = value;
          if (typeof sslConfig === "boolean") {
            c[key] = sslConfig;
          }
          if (typeof sslConfig === "object") {
            c[key] = toConnectionOptions(sslConfig);
          }
        } else if (value !== void 0 && value !== null) {
          if (key === "port") {
            if (value !== "") {
              const v = parseInt(value, 10);
              if (isNaN(v)) {
                throw new Error(`Invalid ${key}: ${value}`);
              }
              c[key] = v;
            }
          } else {
            c[key] = value;
          }
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return poolConfig;
    }
    function parseIntoClientConfig(str) {
      return toClientConfig(parse(str));
    }
    function deprecatedSslModeWarning(sslmode) {
      if (!deprecatedSslModeWarning.warned && typeof process !== "undefined" && process.emitWarning) {
        deprecatedSslModeWarning.warned = true;
        process.emitWarning(`SECURITY WARNING: The SSL modes 'prefer', 'require', and 'verify-ca' are treated as aliases for 'verify-full'.
In the next major version (pg-connection-string v3.0.0 and pg v9.0.0), these modes will adopt standard libpq semantics, which have weaker security guarantees.

To prepare for this change:
- If you want the current behavior, explicitly use 'sslmode=verify-full'
- If you want libpq compatibility now, use 'uselibpqcompat=true&sslmode=${sslmode}'

See https://www.postgresql.org/docs/current/libpq-ssl.html for libpq SSL mode definitions.`);
      }
    }
    module2.exports = parse;
    parse.parse = parse;
    parse.toClientConfig = toClientConfig;
    parse.parseIntoClientConfig = parseIntoClientConfig;
  }
});

// node_modules/pg/lib/connection-parameters.js
var require_connection_parameters = __commonJS({
  "node_modules/pg/lib/connection-parameters.js"(exports2, module2) {
    "use strict";
    var dns = require("dns");
    var defaults2 = require_defaults();
    var parse = require_pg_connection_string().parse;
    var val = function(key, config, envVar) {
      if (config[key]) {
        return config[key];
      }
      if (envVar === void 0) {
        envVar = process.env["PG" + key.toUpperCase()];
      } else if (envVar === false) {
      } else {
        envVar = process.env[envVar];
      }
      return envVar || defaults2[key];
    };
    var readSSLConfigFromEnvironment = function() {
      switch (process.env.PGSSLMODE) {
        case "disable":
          return false;
        case "prefer":
        case "require":
        case "verify-ca":
        case "verify-full":
          return true;
        case "no-verify":
          return { rejectUnauthorized: false };
      }
      return defaults2.ssl;
    };
    var quoteParamValue = function(value) {
      return "'" + ("" + value).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
    };
    var add = function(params, config, paramName) {
      const value = config[paramName];
      if (value !== void 0 && value !== null) {
        params.push(paramName + "=" + quoteParamValue(value));
      }
    };
    var ConnectionParameters = class {
      constructor(config) {
        config = typeof config === "string" ? parse(config) : config || {};
        if (config.connectionString) {
          config = Object.assign({}, config, parse(config.connectionString));
        }
        this.user = val("user", config);
        this.database = val("database", config);
        if (this.database === void 0) {
          this.database = this.user;
        }
        this.port = parseInt(val("port", config), 10);
        this.host = val("host", config);
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: val("password", config)
        });
        this.binary = val("binary", config);
        this.options = val("options", config);
        this.ssl = typeof config.ssl === "undefined" ? readSSLConfigFromEnvironment() : config.ssl;
        if (typeof this.ssl === "string") {
          if (this.ssl === "true") {
            this.ssl = true;
          }
        }
        if (this.ssl === "no-verify") {
          this.ssl = { rejectUnauthorized: false };
        }
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this.sslnegotiation = val("sslnegotiation", config, "PGSSLNEGOTIATION");
        if (this.sslnegotiation !== void 0 && this.sslnegotiation !== "postgres" && this.sslnegotiation !== "direct") {
          throw new Error(
            `Invalid sslnegotiation value: "${this.sslnegotiation}". Valid values are "postgres" and "direct".`
          );
        }
        if (this.sslnegotiation === "direct" && !this.ssl) {
          throw new Error("sslnegotiation=direct requires SSL to be enabled");
        }
        this.client_encoding = val("client_encoding", config);
        this.replication = val("replication", config);
        this.isDomainSocket = !(this.host || "").indexOf("/");
        this.application_name = val("application_name", config, "PGAPPNAME");
        this.fallback_application_name = val("fallback_application_name", config, false);
        this.statement_timeout = val("statement_timeout", config, false);
        this.lock_timeout = val("lock_timeout", config, false);
        this.idle_in_transaction_session_timeout = val("idle_in_transaction_session_timeout", config, false);
        this.query_timeout = val("query_timeout", config, false);
        if (config.connectionTimeoutMillis === void 0) {
          this.connect_timeout = process.env.PGCONNECT_TIMEOUT || 0;
        } else {
          this.connect_timeout = Math.floor(config.connectionTimeoutMillis / 1e3);
        }
        if (config.keepAlive === false) {
          this.keepalives = 0;
        } else if (config.keepAlive === true) {
          this.keepalives = 1;
        }
        if (typeof config.keepAliveInitialDelayMillis === "number") {
          this.keepalives_idle = Math.floor(config.keepAliveInitialDelayMillis / 1e3);
        }
      }
      getLibpqConnectionString(cb) {
        const params = [];
        add(params, this, "user");
        add(params, this, "password");
        add(params, this, "port");
        add(params, this, "application_name");
        add(params, this, "fallback_application_name");
        add(params, this, "connect_timeout");
        add(params, this, "options");
        const ssl = typeof this.ssl === "object" ? this.ssl : this.ssl ? { sslmode: this.ssl } : {};
        add(params, ssl, "sslmode");
        add(params, ssl, "sslca");
        add(params, ssl, "sslkey");
        add(params, ssl, "sslcert");
        add(params, ssl, "sslrootcert");
        add(params, this, "sslnegotiation");
        if (this.database) {
          params.push("dbname=" + quoteParamValue(this.database));
        }
        if (this.replication) {
          params.push("replication=" + quoteParamValue(this.replication));
        }
        if (this.host) {
          params.push("host=" + quoteParamValue(this.host));
        }
        if (this.isDomainSocket) {
          return cb(null, params.join(" "));
        }
        if (this.client_encoding) {
          params.push("client_encoding=" + quoteParamValue(this.client_encoding));
        }
        dns.lookup(this.host, function(err2, address) {
          if (err2) return cb(err2, null);
          params.push("hostaddr=" + quoteParamValue(address));
          return cb(null, params.join(" "));
        });
      }
    };
    module2.exports = ConnectionParameters;
  }
});

// node_modules/pg/lib/result.js
var require_result = __commonJS({
  "node_modules/pg/lib/result.js"(exports2, module2) {
    "use strict";
    var types2 = require_pg_types();
    var matchRegexp = /^([A-Za-z]+)(?: (\d+))?(?: (\d+))?/;
    var Result2 = class {
      constructor(rowMode, types3) {
        this.command = null;
        this.rowCount = null;
        this.oid = null;
        this.rows = [];
        this.fields = [];
        this._parsers = void 0;
        this._types = types3;
        this.RowCtor = null;
        this.rowAsArray = rowMode === "array";
        if (this.rowAsArray) {
          this.parseRow = this._parseRowAsArray;
        }
        this._prebuiltEmptyResultObject = null;
      }
      // adds a command complete message
      addCommandComplete(msg) {
        let match;
        if (msg.text) {
          match = matchRegexp.exec(msg.text);
        } else {
          match = matchRegexp.exec(msg.command);
        }
        if (match) {
          this.command = match[1];
          if (match[3]) {
            this.oid = parseInt(match[2], 10);
            this.rowCount = parseInt(match[3], 10);
          } else if (match[2]) {
            this.rowCount = parseInt(match[2], 10);
          }
        }
      }
      _parseRowAsArray(rowData) {
        const row = new Array(rowData.length);
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          if (rawValue !== null) {
            row[i] = this._parsers[i](rawValue);
          } else {
            row[i] = null;
          }
        }
        return row;
      }
      parseRow(rowData) {
        const row = { ...this._prebuiltEmptyResultObject };
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          const field = this.fields[i].name;
          if (rawValue !== null) {
            const v = this.fields[i].format === "binary" ? Buffer.from(rawValue) : rawValue;
            row[field] = this._parsers[i](v);
          } else {
            row[field] = null;
          }
        }
        return row;
      }
      addRow(row) {
        this.rows.push(row);
      }
      addFields(fieldDescriptions) {
        this.fields = fieldDescriptions;
        if (this.fields.length) {
          this._parsers = new Array(fieldDescriptions.length);
        }
        const row = /* @__PURE__ */ Object.create(null);
        for (let i = 0; i < fieldDescriptions.length; i++) {
          const desc = fieldDescriptions[i];
          row[desc.name] = null;
          if (this._types) {
            this._parsers[i] = this._types.getTypeParser(desc.dataTypeID, desc.format || "text");
          } else {
            this._parsers[i] = types2.getTypeParser(desc.dataTypeID, desc.format || "text");
          }
        }
        this._prebuiltEmptyResultObject = { ...row };
      }
    };
    module2.exports = Result2;
  }
});

// node_modules/pg/lib/query.js
var require_query = __commonJS({
  "node_modules/pg/lib/query.js"(exports2, module2) {
    "use strict";
    var { EventEmitter } = require("events");
    var Result2 = require_result();
    var utils = require_utils();
    var Query2 = class extends EventEmitter {
      constructor(config, values, callback) {
        super();
        config = utils.normalizeQueryConfig(config, values, callback);
        this.text = config.text;
        this.values = config.values;
        this.rows = config.rows;
        this.types = config.types;
        this.name = config.name;
        this.queryMode = config.queryMode;
        this.binary = config.binary;
        this.portal = config.portal || "";
        this.callback = config.callback;
        this._rowMode = config.rowMode;
        if (process.domain && config.callback) {
          this.callback = process.domain.bind(config.callback);
        }
        this._result = new Result2(this._rowMode, this.types);
        this._results = this._result;
        this._canceledDueToError = false;
      }
      requiresPreparation() {
        if (this.queryMode === "extended") {
          return true;
        }
        if (this.name) {
          return true;
        }
        if (this.rows) {
          return true;
        }
        if (!this.text) {
          return false;
        }
        if (!this.values) {
          return false;
        }
        return this.values.length > 0;
      }
      _checkForMultirow() {
        if (this._result.command) {
          if (!Array.isArray(this._results)) {
            this._results = [this._result];
          }
          this._result = new Result2(this._rowMode, this._result._types);
          this._results.push(this._result);
        }
      }
      // associates row metadata from the supplied
      // message with this query object
      // metadata used when parsing row results
      handleRowDescription(msg) {
        this._checkForMultirow();
        this._result.addFields(msg.fields);
        this._accumulateRows = this.callback || !this.listeners("row").length;
      }
      handleDataRow(msg) {
        let row;
        if (this._canceledDueToError) {
          return;
        }
        try {
          row = this._result.parseRow(msg.fields);
        } catch (err2) {
          this._canceledDueToError = err2;
          return;
        }
        this.emit("row", row, this._result);
        if (this._accumulateRows) {
          this._result.addRow(row);
        }
      }
      handleCommandComplete(msg, connection) {
        this._checkForMultirow();
        this._result.addCommandComplete(msg);
        if (this.rows) {
          connection.sync();
        }
      }
      // if a named prepared statement is created with empty query text
      // the backend will send an emptyQuery message but *not* a command complete message
      // since we pipeline sync immediately after execute we don't need to do anything here
      // unless we have rows specified, in which case we did not pipeline the initial sync call
      handleEmptyQuery(connection) {
        if (this.rows) {
          connection.sync();
        }
      }
      handleError(err2, connection) {
        if (this._canceledDueToError) {
          err2 = this._canceledDueToError;
          this._canceledDueToError = false;
        }
        if (this.callback) {
          return this.callback(err2);
        }
        this.emit("error", err2);
      }
      handleReadyForQuery(con) {
        if (this._canceledDueToError) {
          return this.handleError(this._canceledDueToError, con);
        }
        if (this.callback) {
          try {
            this.callback(null, this._results);
          } catch (err2) {
            process.nextTick(() => {
              throw err2;
            });
          }
        }
        this.emit("end", this._results);
      }
      submit(connection) {
        if (typeof this.text !== "string" && typeof this.name !== "string") {
          return new Error("A query must have either text or a name. Supplying neither is unsupported.");
        }
        const previous = connection.parsedStatements[this.name] || connection.submittedNamedStatements[this.name];
        if (this.text && previous && this.text !== previous) {
          return new Error(`Prepared statements must be unique - '${this.name}' was used for a different statement`);
        }
        if (this.values && !Array.isArray(this.values)) {
          return new Error("Query values must be an array");
        }
        if (this.requiresPreparation()) {
          connection.stream.cork && connection.stream.cork();
          try {
            this.prepare(connection);
          } finally {
            connection.stream.uncork && connection.stream.uncork();
          }
        } else {
          connection.query(this.text);
        }
        return null;
      }
      hasBeenParsed(connection) {
        return this.name && (connection.parsedStatements[this.name] !== void 0 || connection.submittedNamedStatements[this.name] !== void 0);
      }
      handlePortalSuspended(connection) {
        this._getRows(connection, this.rows);
      }
      _getRows(connection, rows) {
        connection.execute({
          portal: this.portal,
          rows
        });
        if (!rows) {
          connection.sync();
        } else {
          connection.flush();
        }
      }
      // http://developer.postgresql.org/pgdocs/postgres/protocol-flow.html#PROTOCOL-FLOW-EXT-QUERY
      prepare(connection) {
        if (!this.hasBeenParsed(connection)) {
          connection.parse({
            text: this.text,
            name: this.name,
            types: this.types
          });
          if (this.name) {
            connection.submittedNamedStatements[this.name] = this.text;
          }
        }
        try {
          connection.bind({
            portal: this.portal,
            statement: this.name,
            values: this.values,
            binary: this.binary,
            valueMapper: utils.prepareValue
          });
        } catch (err2) {
          connection.close({ type: "S", name: this.name });
          connection.sync();
          this.handleError(err2, connection);
          return;
        }
        connection.describe({
          type: "P",
          name: this.portal || ""
        });
        this._getRows(connection, this.rows);
      }
      handleCopyInResponse(connection) {
        connection.sendCopyFail("No source stream defined");
      }
      handleCopyData(msg, connection) {
      }
    };
    module2.exports = Query2;
  }
});

// node_modules/pg-protocol/dist/messages.js
var require_messages = __commonJS({
  "node_modules/pg-protocol/dist/messages.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.NoticeMessage = exports2.DataRowMessage = exports2.CommandCompleteMessage = exports2.ReadyForQueryMessage = exports2.NotificationResponseMessage = exports2.BackendKeyDataMessage = exports2.AuthenticationMD5Password = exports2.ParameterStatusMessage = exports2.ParameterDescriptionMessage = exports2.RowDescriptionMessage = exports2.Field = exports2.CopyResponse = exports2.CopyDataMessage = exports2.DatabaseError = exports2.copyDone = exports2.emptyQuery = exports2.replicationStart = exports2.portalSuspended = exports2.noData = exports2.closeComplete = exports2.bindComplete = exports2.parseComplete = void 0;
    exports2.parseComplete = {
      name: "parseComplete",
      length: 5
    };
    exports2.bindComplete = {
      name: "bindComplete",
      length: 5
    };
    exports2.closeComplete = {
      name: "closeComplete",
      length: 5
    };
    exports2.noData = {
      name: "noData",
      length: 5
    };
    exports2.portalSuspended = {
      name: "portalSuspended",
      length: 5
    };
    exports2.replicationStart = {
      name: "replicationStart",
      length: 4
    };
    exports2.emptyQuery = {
      name: "emptyQuery",
      length: 4
    };
    exports2.copyDone = {
      name: "copyDone",
      length: 4
    };
    var DatabaseError2 = class extends Error {
      constructor(message, length, name) {
        super(message);
        this.length = length;
        this.name = name;
      }
    };
    exports2.DatabaseError = DatabaseError2;
    var CopyDataMessage = class {
      constructor(length, chunk) {
        this.length = length;
        this.chunk = chunk;
        this.name = "copyData";
      }
    };
    exports2.CopyDataMessage = CopyDataMessage;
    var CopyResponse = class {
      constructor(length, name, binary, columnCount) {
        this.length = length;
        this.name = name;
        this.binary = binary;
        this.columnTypes = new Array(columnCount);
      }
    };
    exports2.CopyResponse = CopyResponse;
    var Field = class {
      constructor(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, format) {
        this.name = name;
        this.tableID = tableID;
        this.columnID = columnID;
        this.dataTypeID = dataTypeID;
        this.dataTypeSize = dataTypeSize;
        this.dataTypeModifier = dataTypeModifier;
        this.format = format;
      }
    };
    exports2.Field = Field;
    var RowDescriptionMessage = class {
      constructor(length, fieldCount) {
        this.length = length;
        this.fieldCount = fieldCount;
        this.name = "rowDescription";
        this.fields = new Array(this.fieldCount);
      }
    };
    exports2.RowDescriptionMessage = RowDescriptionMessage;
    var ParameterDescriptionMessage = class {
      constructor(length, parameterCount) {
        this.length = length;
        this.parameterCount = parameterCount;
        this.name = "parameterDescription";
        this.dataTypeIDs = new Array(this.parameterCount);
      }
    };
    exports2.ParameterDescriptionMessage = ParameterDescriptionMessage;
    var ParameterStatusMessage = class {
      constructor(length, parameterName, parameterValue) {
        this.length = length;
        this.parameterName = parameterName;
        this.parameterValue = parameterValue;
        this.name = "parameterStatus";
      }
    };
    exports2.ParameterStatusMessage = ParameterStatusMessage;
    var AuthenticationMD5Password = class {
      constructor(length, salt) {
        this.length = length;
        this.salt = salt;
        this.name = "authenticationMD5Password";
      }
    };
    exports2.AuthenticationMD5Password = AuthenticationMD5Password;
    var BackendKeyDataMessage = class {
      constructor(length, processID, secretKey) {
        this.length = length;
        this.processID = processID;
        this.secretKey = secretKey;
        this.name = "backendKeyData";
      }
    };
    exports2.BackendKeyDataMessage = BackendKeyDataMessage;
    var NotificationResponseMessage = class {
      constructor(length, processId, channel, payload) {
        this.length = length;
        this.processId = processId;
        this.channel = channel;
        this.payload = payload;
        this.name = "notification";
      }
    };
    exports2.NotificationResponseMessage = NotificationResponseMessage;
    var ReadyForQueryMessage = class {
      constructor(length, status) {
        this.length = length;
        this.status = status;
        this.name = "readyForQuery";
      }
    };
    exports2.ReadyForQueryMessage = ReadyForQueryMessage;
    var CommandCompleteMessage = class {
      constructor(length, text) {
        this.length = length;
        this.text = text;
        this.name = "commandComplete";
      }
    };
    exports2.CommandCompleteMessage = CommandCompleteMessage;
    var DataRowMessage = class {
      constructor(length, fields) {
        this.length = length;
        this.fields = fields;
        this.name = "dataRow";
        this.fieldCount = fields.length;
      }
    };
    exports2.DataRowMessage = DataRowMessage;
    var NoticeMessage = class {
      constructor(length, message) {
        this.length = length;
        this.message = message;
        this.name = "notice";
      }
    };
    exports2.NoticeMessage = NoticeMessage;
  }
});

// node_modules/pg-protocol/dist/buffer-writer.js
var require_buffer_writer = __commonJS({
  "node_modules/pg-protocol/dist/buffer-writer.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Writer = void 0;
    var Writer = class {
      constructor(size = 256) {
        this.size = size;
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(size);
      }
      ensure(size) {
        const remaining = this.buffer.length - this.offset;
        if (remaining < size) {
          const oldBuffer = this.buffer;
          const newSize = oldBuffer.length + (oldBuffer.length >> 1) + size;
          this.buffer = Buffer.allocUnsafe(newSize);
          oldBuffer.copy(this.buffer, 0, 0, this.offset);
        }
      }
      addInt32(num) {
        this.ensure(4);
        this.buffer[this.offset++] = num >>> 24 & 255;
        this.buffer[this.offset++] = num >>> 16 & 255;
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addInt16(num) {
        this.ensure(2);
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addCString(string) {
        if (!string) {
          this.ensure(1);
        } else {
          const len = Buffer.byteLength(string);
          this.ensure(len + 1);
          this.buffer.write(string, this.offset, "utf-8");
          this.offset += len;
        }
        this.buffer[this.offset++] = 0;
        return this;
      }
      addString(string = "") {
        const len = Buffer.byteLength(string);
        this.ensure(len);
        this.buffer.write(string, this.offset);
        this.offset += len;
        return this;
      }
      // Write an Int32 byte-length prefix immediately followed by the string's UTF-8
      // bytes. Postgres' Bind wire format prefixes every parameter with its length,
      // and doing it in one method computes Buffer.byteLength ONCE — the previous
      // `addInt32(Buffer.byteLength(s)).addString(s)` pairing scanned the string
      // three times (byteLength for the prefix, byteLength again inside addString,
      // then the encode), which is costly for large text parameters.
      addInt32PrefixedString(string) {
        const len = Buffer.byteLength(string);
        this.ensure(4 + len);
        const buffer = this.buffer;
        let offset = this.offset;
        buffer[offset++] = len >>> 24 & 255;
        buffer[offset++] = len >>> 16 & 255;
        buffer[offset++] = len >>> 8 & 255;
        buffer[offset++] = len >>> 0 & 255;
        buffer.write(string, offset, "utf-8");
        this.offset = offset + len;
        return this;
      }
      add(otherBuffer) {
        this.ensure(otherBuffer.length);
        otherBuffer.copy(this.buffer, this.offset);
        this.offset += otherBuffer.length;
        return this;
      }
      /**
       * Appends an uninitialized block of {@link size} bytes to the buffer and returns its offset.
       */
      reserveUnsafe(size) {
        const offset = this.offset;
        this.ensure(size);
        this.offset += size;
        return offset;
      }
      join(code) {
        if (code) {
          this.buffer[this.headerPosition] = code;
          const length = this.offset - (this.headerPosition + 1);
          this.buffer.writeInt32BE(length, this.headerPosition + 1);
        }
        return this.buffer.slice(code ? 0 : 5, this.offset);
      }
      flush(code) {
        const result = this.join(code);
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(this.size);
        return result;
      }
      clear() {
        this.offset = 5;
        this.headerPosition = 0;
      }
    };
    exports2.Writer = Writer;
  }
});

// node_modules/pg-protocol/dist/serializer.js
var require_serializer = __commonJS({
  "node_modules/pg-protocol/dist/serializer.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.serialize = void 0;
    var buffer_writer_1 = require_buffer_writer();
    var writer = new buffer_writer_1.Writer();
    var startup = (opts) => {
      writer.addInt16(3).addInt16(0);
      for (const key of Object.keys(opts)) {
        writer.addCString(key).addCString(opts[key]);
      }
      writer.addCString("client_encoding").addCString("UTF8");
      const bodyBuffer = writer.addCString("").flush();
      const length = bodyBuffer.length + 4;
      return new buffer_writer_1.Writer().addInt32(length).add(bodyBuffer).flush();
    };
    var requestSsl = () => {
      const response = Buffer.allocUnsafe(8);
      response.writeInt32BE(8, 0);
      response.writeInt32BE(80877103, 4);
      return response;
    };
    var password = (password2) => {
      return writer.addCString(password2).flush(
        112
        /* code.startup */
      );
    };
    var sendSASLInitialResponseMessage = function(mechanism, initialResponse) {
      writer.addCString(mechanism).addInt32PrefixedString(initialResponse);
      return writer.flush(
        112
        /* code.startup */
      );
    };
    var sendSCRAMClientFinalMessage = function(additionalData) {
      return writer.addString(additionalData).flush(
        112
        /* code.startup */
      );
    };
    var query2 = (text) => {
      return writer.addCString(text).flush(
        81
        /* code.query */
      );
    };
    var emptyArray = [];
    var parse = (query3) => {
      const name = query3.name || "";
      if (name.length > 63) {
        console.error("Warning! Postgres only supports 63 characters for query names.");
        console.error("You supplied %s (%s)", name, name.length);
        console.error("This can cause conflicts and silent errors executing queries");
      }
      const types2 = query3.types || emptyArray;
      const len = types2.length;
      const buffer = writer.addCString(name).addCString(query3.text).addInt16(len);
      for (let i = 0; i < len; i++) {
        buffer.addInt32(types2[i]);
      }
      return writer.flush(
        80
        /* code.parse */
      );
    };
    var writeValues = function(values, valueMapper, formatsOffset) {
      const len = values.length;
      for (let i = 0; i < len; i++) {
        const mappedVal = valueMapper ? valueMapper(values[i], i) : values[i];
        let formatByte = 0;
        if (mappedVal == null) {
          writer.addInt32(-1);
        } else if (mappedVal instanceof Buffer) {
          formatByte = 1;
          writer.addInt32(mappedVal.length);
          writer.add(mappedVal);
        } else {
          writer.addInt32PrefixedString(mappedVal);
        }
        const buf = writer.buffer;
        buf[formatsOffset++] = 0;
        buf[formatsOffset++] = formatByte;
      }
    };
    var bind = (config = {}) => {
      const portal = config.portal || "";
      const statement = config.statement || "";
      const binary = config.binary || false;
      const values = config.values || emptyArray;
      const len = values.length;
      writer.addCString(portal).addCString(statement);
      writer.addInt16(len);
      const formatsOffset = writer.reserveUnsafe(len * 2);
      writer.addInt16(len);
      try {
        writeValues(values, config.valueMapper, formatsOffset);
      } catch (err2) {
        writer.clear();
        throw err2;
      }
      writer.addInt16(1);
      writer.addInt16(
        binary ? 1 : 0
        /* ParamType.STRING */
      );
      return writer.flush(
        66
        /* code.bind */
      );
    };
    var emptyExecute = Buffer.from([69, 0, 0, 0, 9, 0, 0, 0, 0, 0]);
    var execute = (config) => {
      if (!config || !config.portal && !config.rows) {
        return emptyExecute;
      }
      const portal = config.portal || "";
      const rows = config.rows || 0;
      const portalLength = Buffer.byteLength(portal);
      const len = 4 + portalLength + 1 + 4;
      const buff = Buffer.allocUnsafe(1 + len);
      buff[0] = 69;
      buff.writeInt32BE(len, 1);
      buff.write(portal, 5, "utf-8");
      buff[portalLength + 5] = 0;
      buff.writeUInt32BE(rows, buff.length - 4);
      return buff;
    };
    var cancel = (processID, secretKey) => {
      const buffer = Buffer.allocUnsafe(16);
      buffer.writeInt32BE(16, 0);
      buffer.writeInt16BE(1234, 4);
      buffer.writeInt16BE(5678, 6);
      buffer.writeInt32BE(processID, 8);
      buffer.writeInt32BE(secretKey, 12);
      return buffer;
    };
    var cstringMessage = (code, string) => {
      const stringLen = Buffer.byteLength(string);
      const len = 4 + stringLen + 1;
      const buffer = Buffer.allocUnsafe(1 + len);
      buffer[0] = code;
      buffer.writeInt32BE(len, 1);
      buffer.write(string, 5, "utf-8");
      buffer[len] = 0;
      return buffer;
    };
    var emptyDescribePortal = writer.addCString("P").flush(
      68
      /* code.describe */
    );
    var emptyDescribeStatement = writer.addCString("S").flush(
      68
      /* code.describe */
    );
    var describe = (msg) => {
      return msg.name ? cstringMessage(68, `${msg.type}${msg.name || ""}`) : msg.type === "P" ? emptyDescribePortal : emptyDescribeStatement;
    };
    var close = (msg) => {
      const text = `${msg.type}${msg.name || ""}`;
      return cstringMessage(67, text);
    };
    var copyData = (chunk) => {
      return writer.add(chunk).flush(
        100
        /* code.copyFromChunk */
      );
    };
    var copyFail = (message) => {
      return cstringMessage(102, message);
    };
    var codeOnlyBuffer = (code) => Buffer.from([code, 0, 0, 0, 4]);
    var flushBuffer = codeOnlyBuffer(
      72
      /* code.flush */
    );
    var syncBuffer = codeOnlyBuffer(
      83
      /* code.sync */
    );
    var endBuffer = codeOnlyBuffer(
      88
      /* code.end */
    );
    var copyDoneBuffer = codeOnlyBuffer(
      99
      /* code.copyDone */
    );
    var serialize = {
      startup,
      password,
      requestSsl,
      sendSASLInitialResponseMessage,
      sendSCRAMClientFinalMessage,
      query: query2,
      parse,
      bind,
      execute,
      describe,
      close,
      flush: () => flushBuffer,
      sync: () => syncBuffer,
      end: () => endBuffer,
      copyData,
      copyDone: () => copyDoneBuffer,
      copyFail,
      cancel
    };
    exports2.serialize = serialize;
  }
});

// node_modules/pg-protocol/dist/buffer-reader.js
var require_buffer_reader = __commonJS({
  "node_modules/pg-protocol/dist/buffer-reader.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.BufferReader = void 0;
    var BufferReader = class {
      constructor(offset = 0) {
        this.offset = offset;
        this.buffer = Buffer.allocUnsafe(0);
        this.encoding = "utf-8";
      }
      setBuffer(offset, buffer) {
        this.offset = offset;
        this.buffer = buffer;
      }
      int16() {
        const result = this.buffer.readInt16BE(this.offset);
        this.offset += 2;
        return result;
      }
      byte() {
        const result = this.buffer[this.offset];
        this.offset++;
        return result;
      }
      int32() {
        const result = this.buffer.readInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      uint32() {
        const result = this.buffer.readUInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      string(length) {
        const result = this.buffer.toString(this.encoding, this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
      cstring() {
        const start = this.offset;
        let end = start;
        while (this.buffer[end++]) {
        }
        this.offset = end;
        return this.buffer.toString(this.encoding, start, end - 1);
      }
      bytes(length) {
        const result = this.buffer.slice(this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
    };
    exports2.BufferReader = BufferReader;
  }
});

// node_modules/pg-protocol/dist/parser.js
var require_parser = __commonJS({
  "node_modules/pg-protocol/dist/parser.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Parser = void 0;
    var messages_1 = require_messages();
    var buffer_reader_1 = require_buffer_reader();
    var CODE_LENGTH = 1;
    var LEN_LENGTH = 4;
    var HEADER_LENGTH = CODE_LENGTH + LEN_LENGTH;
    var LATEINIT_LENGTH = -1;
    var emptyBuffer = Buffer.allocUnsafe(0);
    var Parser = class {
      constructor(opts) {
        this.buffer = emptyBuffer;
        this.bufferLength = 0;
        this.bufferOffset = 0;
        this.reader = new buffer_reader_1.BufferReader();
        if ((opts === null || opts === void 0 ? void 0 : opts.mode) === "binary") {
          throw new Error("Binary mode not supported yet");
        }
        this.mode = (opts === null || opts === void 0 ? void 0 : opts.mode) || "text";
      }
      parse(buffer, callback) {
        this.mergeBuffer(buffer);
        const bufferFullLength = this.bufferOffset + this.bufferLength;
        let offset = this.bufferOffset;
        while (offset + HEADER_LENGTH <= bufferFullLength) {
          const code = this.buffer[offset];
          const length = this.buffer.readUInt32BE(offset + CODE_LENGTH);
          const fullMessageLength = CODE_LENGTH + length;
          if (fullMessageLength + offset <= bufferFullLength) {
            const message = this.handlePacket(offset + HEADER_LENGTH, code, length, this.buffer);
            callback(message);
            offset += fullMessageLength;
          } else {
            break;
          }
        }
        if (offset === bufferFullLength) {
          this.buffer = emptyBuffer;
          this.bufferLength = 0;
          this.bufferOffset = 0;
        } else {
          this.bufferLength = bufferFullLength - offset;
          this.bufferOffset = offset;
        }
      }
      mergeBuffer(buffer) {
        if (this.bufferLength > 0) {
          const newLength = this.bufferLength + buffer.byteLength;
          const newFullLength = newLength + this.bufferOffset;
          if (newFullLength > this.buffer.byteLength) {
            let newBuffer;
            if (newLength <= this.buffer.byteLength && this.bufferOffset >= this.bufferLength) {
              newBuffer = this.buffer;
            } else {
              let newBufferLength = this.buffer.byteLength * 2;
              while (newLength >= newBufferLength) {
                newBufferLength *= 2;
              }
              newBuffer = Buffer.allocUnsafe(newBufferLength);
            }
            this.buffer.copy(newBuffer, 0, this.bufferOffset, this.bufferOffset + this.bufferLength);
            this.buffer = newBuffer;
            this.bufferOffset = 0;
          }
          buffer.copy(this.buffer, this.bufferOffset + this.bufferLength);
          this.bufferLength = newLength;
        } else {
          this.buffer = buffer;
          this.bufferOffset = 0;
          this.bufferLength = buffer.byteLength;
        }
      }
      handlePacket(offset, code, length, bytes) {
        const { reader } = this;
        reader.setBuffer(offset, bytes);
        let message;
        switch (code) {
          case 50:
            message = messages_1.bindComplete;
            break;
          case 49:
            message = messages_1.parseComplete;
            break;
          case 51:
            message = messages_1.closeComplete;
            break;
          case 110:
            message = messages_1.noData;
            break;
          case 115:
            message = messages_1.portalSuspended;
            break;
          case 99:
            message = messages_1.copyDone;
            break;
          case 87:
            message = messages_1.replicationStart;
            break;
          case 73:
            message = messages_1.emptyQuery;
            break;
          case 68:
            message = parseDataRowMessage(reader);
            break;
          case 67:
            message = parseCommandCompleteMessage(reader);
            break;
          case 90:
            message = parseReadyForQueryMessage(reader);
            break;
          case 65:
            message = parseNotificationMessage(reader);
            break;
          case 82:
            message = parseAuthenticationResponse(reader, length);
            break;
          case 83:
            message = parseParameterStatusMessage(reader);
            break;
          case 75:
            message = parseBackendKeyData(reader);
            break;
          case 69:
            message = parseErrorMessage(reader, "error");
            break;
          case 78:
            message = parseErrorMessage(reader, "notice");
            break;
          case 84:
            message = parseRowDescriptionMessage(reader);
            break;
          case 116:
            message = parseParameterDescriptionMessage(reader);
            break;
          case 71:
            message = parseCopyInMessage(reader);
            break;
          case 72:
            message = parseCopyOutMessage(reader);
            break;
          case 100:
            message = parseCopyData(reader, length);
            break;
          default:
            return new messages_1.DatabaseError("received invalid response: " + code.toString(16), length, "error");
        }
        reader.setBuffer(0, emptyBuffer);
        message.length = length;
        return message;
      }
    };
    exports2.Parser = Parser;
    var parseReadyForQueryMessage = (reader) => {
      const status = reader.string(1);
      return new messages_1.ReadyForQueryMessage(LATEINIT_LENGTH, status);
    };
    var parseCommandCompleteMessage = (reader) => {
      const text = reader.cstring();
      return new messages_1.CommandCompleteMessage(LATEINIT_LENGTH, text);
    };
    var parseCopyData = (reader, length) => {
      const chunk = reader.bytes(length - 4);
      return new messages_1.CopyDataMessage(LATEINIT_LENGTH, chunk);
    };
    var parseCopyInMessage = (reader) => parseCopyMessage(reader, "copyInResponse");
    var parseCopyOutMessage = (reader) => parseCopyMessage(reader, "copyOutResponse");
    var parseCopyMessage = (reader, messageName) => {
      const isBinary = reader.byte() !== 0;
      const columnCount = reader.int16();
      const message = new messages_1.CopyResponse(LATEINIT_LENGTH, messageName, isBinary, columnCount);
      for (let i = 0; i < columnCount; i++) {
        message.columnTypes[i] = reader.int16();
      }
      return message;
    };
    var parseNotificationMessage = (reader) => {
      const processId = reader.int32();
      const channel = reader.cstring();
      const payload = reader.cstring();
      return new messages_1.NotificationResponseMessage(LATEINIT_LENGTH, processId, channel, payload);
    };
    var parseRowDescriptionMessage = (reader) => {
      const fieldCount = reader.int16();
      const message = new messages_1.RowDescriptionMessage(LATEINIT_LENGTH, fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        message.fields[i] = parseField(reader);
      }
      return message;
    };
    var parseField = (reader) => {
      const name = reader.cstring();
      const tableID = reader.uint32();
      const columnID = reader.int16();
      const dataTypeID = reader.uint32();
      const dataTypeSize = reader.int16();
      const dataTypeModifier = reader.int32();
      const mode = reader.int16() === 0 ? "text" : "binary";
      return new messages_1.Field(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, mode);
    };
    var parseParameterDescriptionMessage = (reader) => {
      const parameterCount = reader.int16();
      const message = new messages_1.ParameterDescriptionMessage(LATEINIT_LENGTH, parameterCount);
      for (let i = 0; i < parameterCount; i++) {
        message.dataTypeIDs[i] = reader.uint32();
      }
      return message;
    };
    var parseDataRowMessage = (reader) => {
      const fieldCount = reader.int16();
      const fields = new Array(fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        const len = reader.int32();
        fields[i] = len === -1 ? null : reader.string(len);
      }
      return new messages_1.DataRowMessage(LATEINIT_LENGTH, fields);
    };
    var parseParameterStatusMessage = (reader) => {
      const name = reader.cstring();
      const value = reader.cstring();
      return new messages_1.ParameterStatusMessage(LATEINIT_LENGTH, name, value);
    };
    var parseBackendKeyData = (reader) => {
      const processID = reader.int32();
      const secretKey = reader.int32();
      return new messages_1.BackendKeyDataMessage(LATEINIT_LENGTH, processID, secretKey);
    };
    var parseAuthenticationResponse = (reader, length) => {
      const code = reader.int32();
      const message = {
        name: "authenticationOk",
        length
      };
      switch (code) {
        case 0:
          break;
        case 3:
          if (message.length === 8) {
            message.name = "authenticationCleartextPassword";
          }
          break;
        case 5:
          if (message.length === 12) {
            message.name = "authenticationMD5Password";
            const salt = reader.bytes(4);
            return new messages_1.AuthenticationMD5Password(LATEINIT_LENGTH, salt);
          }
          break;
        case 10:
          {
            message.name = "authenticationSASL";
            message.mechanisms = [];
            let mechanism;
            do {
              mechanism = reader.cstring();
              if (mechanism) {
                message.mechanisms.push(mechanism);
              }
            } while (mechanism);
          }
          break;
        case 11:
          message.name = "authenticationSASLContinue";
          message.data = reader.string(length - 8);
          break;
        case 12:
          message.name = "authenticationSASLFinal";
          message.data = reader.string(length - 8);
          break;
        default:
          throw new Error("Unknown authenticationOk message type " + code);
      }
      return message;
    };
    var parseErrorMessage = (reader, name) => {
      const fields = {};
      let fieldType = reader.string(1);
      while (fieldType !== "\0") {
        fields[fieldType] = reader.cstring();
        fieldType = reader.string(1);
      }
      const messageValue = fields.M;
      const message = name === "notice" ? new messages_1.NoticeMessage(LATEINIT_LENGTH, messageValue) : new messages_1.DatabaseError(messageValue, LATEINIT_LENGTH, name);
      message.severity = fields.S;
      message.code = fields.C;
      message.detail = fields.D;
      message.hint = fields.H;
      message.position = fields.P;
      message.internalPosition = fields.p;
      message.internalQuery = fields.q;
      message.where = fields.W;
      message.schema = fields.s;
      message.table = fields.t;
      message.column = fields.c;
      message.dataType = fields.d;
      message.constraint = fields.n;
      message.file = fields.F;
      message.line = fields.L;
      message.routine = fields.R;
      return message;
    };
  }
});

// node_modules/pg-protocol/dist/index.js
var require_dist = __commonJS({
  "node_modules/pg-protocol/dist/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.DatabaseError = exports2.serialize = void 0;
    exports2.parse = parse;
    var messages_1 = require_messages();
    Object.defineProperty(exports2, "DatabaseError", { enumerable: true, get: function() {
      return messages_1.DatabaseError;
    } });
    var serializer_1 = require_serializer();
    Object.defineProperty(exports2, "serialize", { enumerable: true, get: function() {
      return serializer_1.serialize;
    } });
    var parser_1 = require_parser();
    function parse(stream, callback) {
      const parser = new parser_1.Parser();
      stream.on("data", (buffer) => parser.parse(buffer, callback));
      return new Promise((resolve) => stream.on("end", () => resolve()));
    }
  }
});

// node_modules/pg-cloudflare/dist/empty.js
var require_empty = __commonJS({
  "node_modules/pg-cloudflare/dist/empty.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = {};
  }
});

// node_modules/pg/lib/stream.js
var require_stream = __commonJS({
  "node_modules/pg/lib/stream.js"(exports2, module2) {
    var { getStream, getSecureStream } = getStreamFuncs();
    module2.exports = {
      /**
       * Get a socket stream compatible with the current runtime environment.
       * @returns {Duplex}
       */
      getStream,
      /**
       * Get a TLS secured socket, compatible with the current environment,
       * using the socket and other settings given in `options`.
       * @returns {Duplex}
       */
      getSecureStream
    };
    function getNodejsStreamFuncs() {
      function getStream2(ssl) {
        const net = require("net");
        return new net.Socket();
      }
      function getSecureStream2(options) {
        const tls = require("tls");
        return tls.connect(options);
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function getCloudflareStreamFuncs() {
      function getStream2(ssl) {
        const { CloudflareSocket } = require_empty();
        return new CloudflareSocket(ssl);
      }
      function getSecureStream2(options) {
        options.socket.startTls(options);
        return options.socket;
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function isCloudflareRuntime() {
      if (typeof navigator === "object" && navigator !== null && typeof navigator.userAgent === "string") {
        return navigator.userAgent === "Cloudflare-Workers";
      }
      if (typeof Response === "function") {
        const resp = new Response(null, { cf: { thing: true } });
        if (typeof resp.cf === "object" && resp.cf !== null && resp.cf.thing) {
          return true;
        }
      }
      return false;
    }
    function getStreamFuncs() {
      if (isCloudflareRuntime()) {
        return getCloudflareStreamFuncs();
      }
      return getNodejsStreamFuncs();
    }
  }
});

// node_modules/pg/lib/connection.js
var require_connection = __commonJS({
  "node_modules/pg/lib/connection.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var { parse, serialize } = require_dist();
    var stream = require_stream();
    var { getStream } = stream;
    var flushBuffer = serialize.flush();
    var syncBuffer = serialize.sync();
    var endBuffer = serialize.end();
    var Connection2 = class extends EventEmitter {
      constructor(config) {
        super();
        config = config || {};
        this.stream = config.stream || getStream(config.ssl);
        if (typeof this.stream === "function") {
          this.stream = this.stream(config);
        }
        this._keepAlive = config.keepAlive;
        this._keepAliveInitialDelayMillis = config.keepAliveInitialDelayMillis;
        this.parsedStatements = {};
        this.submittedNamedStatements = {};
        this.ssl = config.ssl || false;
        this.sslNegotiation = config.sslNegotiation || "postgres";
        this._ending = false;
        this._emitMessage = false;
        const self = this;
        this.on("newListener", function(eventName) {
          if (eventName === "message") {
            self._emitMessage = true;
          }
        });
      }
      connect(port, host) {
        const self = this;
        this._connecting = true;
        this.stream.setNoDelay(true);
        this.stream.connect(port, host);
        this.stream.once("connect", function() {
          if (self._keepAlive) {
            self.stream.setKeepAlive(true, self._keepAliveInitialDelayMillis);
          }
          self.emit("connect");
        });
        const reportStreamError = function(error) {
          if (self._ending && (error.code === "ECONNRESET" || error.code === "EPIPE")) {
            return;
          }
          self.emit("error", error);
        };
        this.stream.on("error", reportStreamError);
        this.stream.on("close", function() {
          self.emit("end");
        });
        if (!this.ssl) {
          return this.attachListeners(this.stream);
        }
        if (this.sslNegotiation === "direct") {
          return this.stream.once("connect", function() {
            self.upgradeToSSL(host, reportStreamError);
          });
        }
        this.stream.once("data", function(buffer) {
          const responseCode = buffer.toString("utf8");
          switch (responseCode) {
            case "S":
              break;
            case "N":
              self.stream.end();
              return self.emit("error", new Error("The server does not support SSL connections"));
            default:
              self.stream.end();
              return self.emit("error", new Error("There was an error establishing an SSL connection"));
          }
          self.upgradeToSSL(host, reportStreamError);
        });
      }
      upgradeToSSL(host, reportStreamError) {
        const self = this;
        const options = {
          socket: self.stream,
          // tls.connect checks the server identity against `servername`, falling
          // back to `host` and then to 'localhost'. `servername` must stay unset
          // for IP addresses (see below), so `host` is needed to keep certificate
          // validation working when connecting to an IP address.
          host
        };
        if (self.ssl !== true) {
          Object.assign(options, self.ssl);
          if ("key" in self.ssl) {
            options.key = self.ssl.key;
          }
        }
        if (self.sslNegotiation === "direct") {
          options.ALPNProtocols = ["postgresql"];
        }
        const net = require("net");
        if (net.isIP && net.isIP(host) === 0) {
          options.servername = host;
        }
        try {
          self.stream = stream.getSecureStream(options);
        } catch (err2) {
          return self.emit("error", err2);
        }
        self.attachListeners(self.stream);
        self.stream.on("error", reportStreamError);
        self.emit("sslconnect");
      }
      attachListeners(stream2) {
        parse(stream2, (msg) => {
          const eventName = msg.name === "error" ? "errorMessage" : msg.name;
          if (this._emitMessage) {
            this.emit("message", msg);
          }
          this.emit(eventName, msg);
        });
      }
      requestSsl() {
        this.stream.write(serialize.requestSsl());
      }
      startup(config) {
        this.stream.write(serialize.startup(config));
      }
      cancel(processID, secretKey) {
        this._send(serialize.cancel(processID, secretKey));
      }
      password(password) {
        this._send(serialize.password(password));
      }
      sendSASLInitialResponseMessage(mechanism, initialResponse) {
        this._send(serialize.sendSASLInitialResponseMessage(mechanism, initialResponse));
      }
      sendSCRAMClientFinalMessage(additionalData) {
        this._send(serialize.sendSCRAMClientFinalMessage(additionalData));
      }
      _send(buffer) {
        if (!this.stream.writable) {
          return false;
        }
        return this.stream.write(buffer);
      }
      query(text) {
        this._send(serialize.query(text));
      }
      // send parse message
      parse(query2) {
        this._send(serialize.parse(query2));
      }
      // send bind message
      bind(config) {
        this._send(serialize.bind(config));
      }
      // send execute message
      execute(config) {
        this._send(serialize.execute(config));
      }
      flush() {
        if (this.stream.writable) {
          this.stream.write(flushBuffer);
        }
      }
      sync() {
        this._send(syncBuffer);
      }
      ref() {
        this.stream.ref();
      }
      unref() {
        this.stream.unref();
      }
      end() {
        this._ending = true;
        if (!this._connecting || !this.stream.writable) {
          this.stream.end();
          return;
        }
        return this.stream.write(endBuffer, () => {
          this.stream.end();
        });
      }
      close(msg) {
        this._send(serialize.close(msg));
      }
      describe(msg) {
        this._send(serialize.describe(msg));
      }
      sendCopyFromChunk(chunk) {
        this._send(serialize.copyData(chunk));
      }
      endCopyFrom() {
        this._send(serialize.copyDone());
      }
      sendCopyFail(msg) {
        this._send(serialize.copyFail(msg));
      }
    };
    module2.exports = Connection2;
  }
});

// node_modules/split2/index.js
var require_split2 = __commonJS({
  "node_modules/split2/index.js"(exports2, module2) {
    "use strict";
    var { Transform } = require("stream");
    var { StringDecoder } = require("string_decoder");
    var kLast = Symbol("last");
    var kDecoder = Symbol("decoder");
    function transform(chunk, enc, cb) {
      let list;
      if (this.overflow) {
        const buf = this[kDecoder].write(chunk);
        list = buf.split(this.matcher);
        if (list.length === 1) return cb();
        list.shift();
        this.overflow = false;
      } else {
        this[kLast] += this[kDecoder].write(chunk);
        list = this[kLast].split(this.matcher);
      }
      this[kLast] = list.pop();
      for (let i = 0; i < list.length; i++) {
        try {
          push(this, this.mapper(list[i]));
        } catch (error) {
          return cb(error);
        }
      }
      this.overflow = this[kLast].length > this.maxLength;
      if (this.overflow && !this.skipOverflow) {
        cb(new Error("maximum buffer reached"));
        return;
      }
      cb();
    }
    function flush(cb) {
      this[kLast] += this[kDecoder].end();
      if (this[kLast]) {
        try {
          push(this, this.mapper(this[kLast]));
        } catch (error) {
          return cb(error);
        }
      }
      cb();
    }
    function push(self, val) {
      if (val !== void 0) {
        self.push(val);
      }
    }
    function noop(incoming) {
      return incoming;
    }
    function split(matcher, mapper, options) {
      matcher = matcher || /\r?\n/;
      mapper = mapper || noop;
      options = options || {};
      switch (arguments.length) {
        case 1:
          if (typeof matcher === "function") {
            mapper = matcher;
            matcher = /\r?\n/;
          } else if (typeof matcher === "object" && !(matcher instanceof RegExp) && !matcher[Symbol.split]) {
            options = matcher;
            matcher = /\r?\n/;
          }
          break;
        case 2:
          if (typeof matcher === "function") {
            options = mapper;
            mapper = matcher;
            matcher = /\r?\n/;
          } else if (typeof mapper === "object") {
            options = mapper;
            mapper = noop;
          }
      }
      options = Object.assign({}, options);
      options.autoDestroy = true;
      options.transform = transform;
      options.flush = flush;
      options.readableObjectMode = true;
      const stream = new Transform(options);
      stream[kLast] = "";
      stream[kDecoder] = new StringDecoder("utf8");
      stream.matcher = matcher;
      stream.mapper = mapper;
      stream.maxLength = options.maxLength;
      stream.skipOverflow = options.skipOverflow || false;
      stream.overflow = false;
      stream._destroy = function(err2, cb) {
        this._writableState.errorEmitted = false;
        cb(err2);
      };
      return stream;
    }
    module2.exports = split;
  }
});

// node_modules/pgpass/lib/helper.js
var require_helper = __commonJS({
  "node_modules/pgpass/lib/helper.js"(exports2, module2) {
    "use strict";
    var path2 = require("path");
    var Stream = require("stream").Stream;
    var split = require_split2();
    var util = require("util");
    var defaultPort = 5432;
    var isWin = process.platform === "win32";
    var warnStream = process.stderr;
    var S_IRWXG = 56;
    var S_IRWXO = 7;
    var S_IFMT = 61440;
    var S_IFREG = 32768;
    function isRegFile(mode) {
      return (mode & S_IFMT) == S_IFREG;
    }
    var fieldNames = ["host", "port", "database", "user", "password"];
    var nrOfFields = fieldNames.length;
    var passKey = fieldNames[nrOfFields - 1];
    function warn() {
      var isWritable = warnStream instanceof Stream && true === warnStream.writable;
      if (isWritable) {
        var args = Array.prototype.slice.call(arguments).concat("\n");
        warnStream.write(util.format.apply(util, args));
      }
    }
    Object.defineProperty(module2.exports, "isWin", {
      get: function() {
        return isWin;
      },
      set: function(val) {
        isWin = val;
      }
    });
    module2.exports.warnTo = function(stream) {
      var old = warnStream;
      warnStream = stream;
      return old;
    };
    module2.exports.getFileName = function(rawEnv) {
      var env = rawEnv || process.env;
      var file = env.PGPASSFILE || (isWin ? path2.join(env.APPDATA || "./", "postgresql", "pgpass.conf") : path2.join(env.HOME || "./", ".pgpass"));
      return file;
    };
    module2.exports.usePgPass = function(stats, fname) {
      if (Object.prototype.hasOwnProperty.call(process.env, "PGPASSWORD")) {
        return false;
      }
      if (isWin) {
        return true;
      }
      fname = fname || "<unkn>";
      if (!isRegFile(stats.mode)) {
        warn('WARNING: password file "%s" is not a plain file', fname);
        return false;
      }
      if (stats.mode & (S_IRWXG | S_IRWXO)) {
        warn('WARNING: password file "%s" has group or world access; permissions should be u=rw (0600) or less', fname);
        return false;
      }
      return true;
    };
    var matcher = module2.exports.match = function(connInfo, entry) {
      return fieldNames.slice(0, -1).reduce(function(prev, field, idx) {
        if (idx == 1) {
          if (Number(connInfo[field] || defaultPort) === Number(entry[field])) {
            return prev && true;
          }
        }
        return prev && (entry[field] === "*" || entry[field] === connInfo[field]);
      }, true);
    };
    module2.exports.getPassword = function(connInfo, stream, cb) {
      var pass;
      var lineStream = stream.pipe(split());
      function onLine(line) {
        var entry = parseLine(line);
        if (entry && isValidEntry(entry) && matcher(connInfo, entry)) {
          pass = entry[passKey];
          lineStream.end();
        }
      }
      var onEnd = function() {
        stream.destroy();
        cb(pass);
      };
      var onErr = function(err2) {
        stream.destroy();
        warn("WARNING: error on reading file: %s", err2);
        cb(void 0);
      };
      stream.on("error", onErr);
      lineStream.on("data", onLine).on("end", onEnd).on("error", onErr);
    };
    var parseLine = module2.exports.parseLine = function(line) {
      if (line.length < 11 || line.match(/^\s+#/)) {
        return null;
      }
      var curChar = "";
      var prevChar = "";
      var fieldIdx = 0;
      var startIdx = 0;
      var endIdx = 0;
      var obj = {};
      var isLastField = false;
      var addToObj = function(idx, i0, i1) {
        var field = line.substring(i0, i1);
        if (!Object.hasOwnProperty.call(process.env, "PGPASS_NO_DEESCAPE")) {
          field = field.replace(/\\([:\\])/g, "$1");
        }
        obj[fieldNames[idx]] = field;
      };
      for (var i = 0; i < line.length - 1; i += 1) {
        curChar = line.charAt(i + 1);
        prevChar = line.charAt(i);
        isLastField = fieldIdx == nrOfFields - 1;
        if (isLastField) {
          addToObj(fieldIdx, startIdx);
          break;
        }
        if (i >= 0 && curChar == ":" && prevChar !== "\\") {
          addToObj(fieldIdx, startIdx, i + 1);
          startIdx = i + 2;
          fieldIdx += 1;
        }
      }
      obj = Object.keys(obj).length === nrOfFields ? obj : null;
      return obj;
    };
    var isValidEntry = module2.exports.isValidEntry = function(entry) {
      var rules = {
        // host
        0: function(x) {
          return x.length > 0;
        },
        // port
        1: function(x) {
          if (x === "*") {
            return true;
          }
          x = Number(x);
          return isFinite(x) && x > 0 && x < 9007199254740992 && Math.floor(x) === x;
        },
        // database
        2: function(x) {
          return x.length > 0;
        },
        // username
        3: function(x) {
          return x.length > 0;
        },
        // password
        4: function(x) {
          return x.length > 0;
        }
      };
      for (var idx = 0; idx < fieldNames.length; idx += 1) {
        var rule = rules[idx];
        var value = entry[fieldNames[idx]] || "";
        var res = rule(value);
        if (!res) {
          return false;
        }
      }
      return true;
    };
  }
});

// node_modules/pgpass/lib/index.js
var require_lib = __commonJS({
  "node_modules/pgpass/lib/index.js"(exports2, module2) {
    "use strict";
    var path2 = require("path");
    var fs2 = require("fs");
    var helper = require_helper();
    module2.exports = function(connInfo, cb) {
      var file = helper.getFileName();
      fs2.stat(file, function(err2, stat) {
        if (err2 || !helper.usePgPass(stat, file)) {
          return cb(void 0);
        }
        var st = fs2.createReadStream(file);
        helper.getPassword(connInfo, st, cb);
      });
    };
    module2.exports.warnTo = helper.warnTo;
  }
});

// node_modules/pg/lib/client.js
var require_client = __commonJS({
  "node_modules/pg/lib/client.js"(exports2, module2) {
    var EventEmitter = require("events").EventEmitter;
    var utils = require_utils();
    var nodeUtils = require("util");
    var sasl = require_sasl();
    var TypeOverrides2 = require_type_overrides();
    var ConnectionParameters = require_connection_parameters();
    var Query2 = require_query();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var crypto = require_utils2();
    var activeQueryDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.activeQuery is deprecated and will be removed in pg@9.0"
    );
    var queryQueueDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.queryQueue is deprecated and will be removed in pg@9.0."
    );
    var pgPassDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "pgpass support is deprecated and will be removed in pg@9.0. You can provide an async function as the password property to the Client/Pool constructor that returns a password instead. Within this function you can call the pgpass module in your own code."
    );
    var byoPromiseDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Passing a custom Promise implementation to the Client/Pool constructor is deprecated and will be removed in pg@9.0."
    );
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    function coerceNumberOrDefault(value, defaultValue) {
      if (typeof value === "number") {
        return Number.isFinite(value) ? value : defaultValue;
      }
      if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        return Number.isFinite(n) ? n : defaultValue;
      }
      return defaultValue;
    }
    var Client2 = class extends EventEmitter {
      constructor(config) {
        super();
        this.connectionParameters = new ConnectionParameters(config);
        this.user = this.connectionParameters.user;
        this.database = this.connectionParameters.database;
        this.port = this.connectionParameters.port;
        this.host = this.connectionParameters.host;
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: this.connectionParameters.password
        });
        this.replication = this.connectionParameters.replication;
        const c = config || {};
        if (c.Promise) {
          byoPromiseDeprecationNotice();
        }
        this._Promise = c.Promise || global.Promise;
        this._types = new TypeOverrides2(c.types);
        this._ending = false;
        this._ended = false;
        this._connecting = false;
        this._connected = false;
        this._connectionError = false;
        this._queryable = true;
        this._activeQuery = null;
        this._txStatus = null;
        this.enableChannelBinding = Boolean(c.enableChannelBinding);
        this.scramMaxIterations = coerceNumberOrDefault(c.scramMaxIterations, sasl.DEFAULT_MAX_SCRAM_ITERATIONS);
        this.connection = c.connection || new Connection2({
          stream: c.stream,
          ssl: this.connectionParameters.ssl,
          sslNegotiation: this.connectionParameters.sslnegotiation,
          keepAlive: c.keepAlive || false,
          keepAliveInitialDelayMillis: c.keepAliveInitialDelayMillis || 0,
          encoding: this.connectionParameters.client_encoding || "utf8"
        });
        this._queryQueue = [];
        this._sentQueryQueue = [];
        this.pipeline = Boolean(c.pipeline);
        this.binary = c.binary || defaults2.binary;
        this.processID = null;
        this.secretKey = null;
        this.ssl = this.connectionParameters.ssl || false;
        this.sslNegotiation = this.connectionParameters.sslnegotiation || "postgres";
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this._connectionTimeoutMillis = c.connectionTimeoutMillis || 0;
      }
      get activeQuery() {
        activeQueryDeprecationNotice();
        return this._activeQuery;
      }
      set activeQuery(val) {
        activeQueryDeprecationNotice();
        this._activeQuery = val;
      }
      _getActiveQuery() {
        return this._activeQuery;
      }
      _errorAllQueries(err2) {
        const enqueueError = (query2) => {
          process.nextTick(() => {
            query2.handleError(err2, this.connection);
          });
        };
        const activeQuery = this._getActiveQuery();
        if (activeQuery) {
          enqueueError(activeQuery);
          this._activeQuery = null;
        }
        this._sentQueryQueue.forEach(enqueueError);
        this._sentQueryQueue.length = 0;
        this._queryQueue.forEach(enqueueError);
        this._queryQueue.length = 0;
      }
      _connect(callback) {
        const self = this;
        const con = this.connection;
        this._connectionCallback = callback;
        if (this._connecting || this._connected) {
          const err2 = new Error("Client has already been connected. You cannot reuse a client.");
          process.nextTick(() => {
            callback(err2);
          });
          return;
        }
        this._connecting = true;
        if (this._connectionTimeoutMillis > 0) {
          this.connectionTimeoutHandle = setTimeout(() => {
            con._ending = true;
            con.stream.destroy(new Error("timeout expired"));
          }, this._connectionTimeoutMillis);
          if (this.connectionTimeoutHandle.unref) {
            this.connectionTimeoutHandle.unref();
          }
        }
        if (this.host && this.host.indexOf("/") === 0) {
          con.connect(this.host + "/.s.PGSQL." + this.port);
        } else {
          con.connect(this.port, this.host);
        }
        con.on("connect", function() {
          if (self.ssl) {
            if (self.sslNegotiation !== "direct") {
              con.requestSsl();
            }
          } else {
            con.startup(self.getStartupConf());
          }
        });
        con.on("sslconnect", function() {
          con.startup(self.getStartupConf());
        });
        this._attachListeners(con);
        con.once("end", () => {
          const error = this._ending ? new Error("Connection terminated") : new Error("Connection terminated unexpectedly");
          clearTimeout(this.connectionTimeoutHandle);
          this._errorAllQueries(error);
          this._ended = true;
          if (!this._ending) {
            if (this._connecting && !this._connectionError) {
              if (this._connectionCallback) {
                this._connectionCallback(error);
              } else {
                this._handleErrorEvent(error);
              }
            } else if (!this._connectionError) {
              this._handleErrorEvent(error);
            }
          }
          process.nextTick(() => {
            this.emit("end");
          });
        });
      }
      connect(callback) {
        if (callback) {
          this._connect(callback);
          return;
        }
        return new this._Promise((resolve, reject) => {
          this._connect((error) => {
            if (error) {
              reject(error);
            } else {
              resolve(this);
            }
          });
        });
      }
      _attachListeners(con) {
        con.on("authenticationCleartextPassword", this._handleAuthCleartextPassword.bind(this));
        con.on("authenticationMD5Password", this._handleAuthMD5Password.bind(this));
        con.on("authenticationSASL", this._handleAuthSASL.bind(this));
        con.on("authenticationSASLContinue", this._handleAuthSASLContinue.bind(this));
        con.on("authenticationSASLFinal", this._handleAuthSASLFinal.bind(this));
        con.on("backendKeyData", this._handleBackendKeyData.bind(this));
        con.on("error", this._handleErrorEvent.bind(this));
        con.on("errorMessage", this._handleErrorMessage.bind(this));
        con.on("readyForQuery", this._handleReadyForQuery.bind(this));
        con.on("notice", this._handleNotice.bind(this));
        con.on("rowDescription", this._handleRowDescription.bind(this));
        con.on("dataRow", this._handleDataRow.bind(this));
        con.on("portalSuspended", this._handlePortalSuspended.bind(this));
        con.on("emptyQuery", this._handleEmptyQuery.bind(this));
        con.on("commandComplete", this._handleCommandComplete.bind(this));
        con.on("parseComplete", this._handleParseComplete.bind(this));
        con.on("copyInResponse", this._handleCopyInResponse.bind(this));
        con.on("copyData", this._handleCopyData.bind(this));
        con.on("notification", this._handleNotification.bind(this));
      }
      _getPassword(cb) {
        const con = this.connection;
        if (typeof this.password === "function") {
          this._Promise.resolve().then(() => this.password(this.connectionParameters)).then((pass) => {
            if (pass !== void 0) {
              if (typeof pass !== "string") {
                con.emit("error", new TypeError("Password must be a string"));
                return;
              }
              this.connectionParameters.password = this.password = pass;
            } else {
              this.connectionParameters.password = this.password = null;
            }
            cb();
          }).catch((err2) => {
            con.emit("error", err2);
          });
        } else if (this.password !== null) {
          cb();
        } else {
          try {
            const pgPass = require_lib();
            pgPass(this.connectionParameters, (pass) => {
              if (void 0 !== pass) {
                pgPassDeprecationNotice();
                this.connectionParameters.password = this.password = pass;
              }
              cb();
            });
          } catch (e) {
            this.emit("error", e);
          }
        }
      }
      _handleAuthCleartextPassword(msg) {
        this._getPassword(() => {
          this.connection.password(this.password);
        });
      }
      _handleAuthMD5Password(msg) {
        this._getPassword(async () => {
          try {
            const hashedPassword = await crypto.postgresMd5PasswordHash(this.user, this.password, msg.salt);
            this.connection.password(hashedPassword);
          } catch (e) {
            this.emit("error", e);
          }
        });
      }
      _handleAuthSASL(msg) {
        this._getPassword(() => {
          try {
            this.saslSession = sasl.startSession(
              msg.mechanisms,
              this.enableChannelBinding && this.connection.stream,
              this.scramMaxIterations
            );
            this.connection.sendSASLInitialResponseMessage(this.saslSession.mechanism, this.saslSession.response);
          } catch (err2) {
            this.connection.emit("error", err2);
          }
        });
      }
      async _handleAuthSASLContinue(msg) {
        try {
          await sasl.continueSession(
            this.saslSession,
            this.password,
            msg.data,
            this.enableChannelBinding && this.connection.stream
          );
          this.connection.sendSCRAMClientFinalMessage(this.saslSession.response);
        } catch (err2) {
          this.connection.emit("error", err2);
        }
      }
      _handleAuthSASLFinal(msg) {
        try {
          sasl.finalizeSession(this.saslSession, msg.data);
          this.saslSession = null;
        } catch (err2) {
          this.connection.emit("error", err2);
        }
      }
      _handleBackendKeyData(msg) {
        this.processID = msg.processID;
        this.secretKey = msg.secretKey;
      }
      _handleReadyForQuery(msg) {
        if (this._connecting) {
          this._connecting = false;
          this._connected = true;
          clearTimeout(this.connectionTimeoutHandle);
          if (this._connectionCallback) {
            this._connectionCallback(null, this);
            this._connectionCallback = null;
          }
          this.emit("connect");
        }
        const activeQuery = this._getActiveQuery();
        this._activeQuery = null;
        this._txStatus = msg?.status ?? null;
        this.readyForQuery = true;
        if (activeQuery) {
          activeQuery.handleReadyForQuery(this.connection);
        }
        this._pulseQueryQueue();
      }
      // if we receive an error event or error message
      // during the connection process we handle it here
      _handleErrorWhileConnecting(err2) {
        if (this._connectionError) {
          return;
        }
        this._connectionError = true;
        clearTimeout(this.connectionTimeoutHandle);
        if (this._connectionCallback) {
          return this._connectionCallback(err2);
        }
        this.emit("error", err2);
      }
      // if we're connected and we receive an error event from the connection
      // this means the socket is dead - do a hard abort of all queries and emit
      // the socket error on the client as well
      _handleErrorEvent(err2) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(err2);
        }
        this._queryable = false;
        this._errorAllQueries(err2);
        this.emit("error", err2);
      }
      // handle error messages from the postgres backend
      _handleErrorMessage(msg) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(msg);
        }
        const activeQuery = this._getActiveQuery();
        if (!activeQuery) {
          this._handleErrorEvent(msg);
          return;
        }
        this._activeQuery = null;
        if (activeQuery.name) {
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
        activeQuery.handleError(msg, this.connection);
      }
      _handleRowDescription(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected rowDescription message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleRowDescription(msg);
      }
      _handleDataRow(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected dataRow message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleDataRow(msg);
      }
      _handlePortalSuspended(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected portalSuspended message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handlePortalSuspended(this.connection);
      }
      _handleEmptyQuery(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected emptyQuery message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleEmptyQuery(this.connection);
      }
      _handleCommandComplete(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected commandComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCommandComplete(msg, this.connection);
      }
      _handleParseComplete() {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected parseComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        if (activeQuery.name) {
          this.connection.parsedStatements[activeQuery.name] = activeQuery.text;
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
      }
      _handleCopyInResponse(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyInResponse message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyInResponse(this.connection);
      }
      _handleCopyData(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyData message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyData(msg, this.connection);
      }
      _handleNotification(msg) {
        this.emit("notification", msg);
      }
      _handleNotice(msg) {
        this.emit("notice", msg);
      }
      getStartupConf() {
        const params = this.connectionParameters;
        const data = {
          user: params.user,
          database: params.database
        };
        const appName = params.application_name || params.fallback_application_name;
        if (appName) {
          data.application_name = appName;
        }
        if (params.replication) {
          data.replication = "" + params.replication;
        }
        if (params.statement_timeout) {
          data.statement_timeout = String(parseInt(params.statement_timeout, 10));
        }
        if (params.lock_timeout) {
          data.lock_timeout = String(parseInt(params.lock_timeout, 10));
        }
        if (params.idle_in_transaction_session_timeout) {
          data.idle_in_transaction_session_timeout = String(parseInt(params.idle_in_transaction_session_timeout, 10));
        }
        if (params.options) {
          data.options = params.options;
        }
        return data;
      }
      cancel(client, query2) {
        if (client.activeQuery === query2) {
          const con = this.connection;
          if (this.host && this.host.indexOf("/") === 0) {
            con.connect(this.host + "/.s.PGSQL." + this.port);
          } else {
            con.connect(this.port, this.host);
          }
          con.on("connect", function() {
            con.cancel(client.processID, client.secretKey);
          });
        } else if (client._queryQueue.indexOf(query2) !== -1) {
          client._queryQueue.splice(client._queryQueue.indexOf(query2), 1);
        } else if (client._sentQueryQueue.indexOf(query2) !== -1) {
          query2.callback = () => {
          };
        }
      }
      setTypeParser(oid, format, parseFn) {
        return this._types.setTypeParser(oid, format, parseFn);
      }
      getTypeParser(oid, format) {
        return this._types.getTypeParser(oid, format);
      }
      // escapeIdentifier and escapeLiteral moved to utility functions & exported
      // on PG
      // re-exported here for backwards compatibility
      escapeIdentifier(str) {
        return utils.escapeIdentifier(str);
      }
      escapeLiteral(str) {
        return utils.escapeLiteral(str);
      }
      _pulseQueryQueue() {
        if (this.pipeline) {
          this._pulsePipelinedQueryQueue();
          return;
        }
        if (this.readyForQuery === true) {
          this._activeQuery = this._queryQueue.shift();
          const activeQuery = this._getActiveQuery();
          if (activeQuery) {
            this.readyForQuery = false;
            this.hasExecuted = true;
            const queryError = activeQuery.submit(this.connection);
            if (queryError) {
              process.nextTick(() => {
                activeQuery.handleError(queryError, this.connection);
                this.readyForQuery = true;
                this._pulseQueryQueue();
              });
            }
          } else if (this.hasExecuted) {
            this._activeQuery = null;
            this.emit("drain");
          }
        }
      }
      _pulsePipelinedQueryQueue() {
        if (!this._connected || !this._queryable) {
          return;
        }
        while (this._queryQueue.length > 0) {
          const query2 = this._queryQueue.shift();
          this.hasExecuted = true;
          const queryError = query2.submit(this.connection);
          if (queryError) {
            process.nextTick(() => {
              query2.handleError(queryError, this.connection);
            });
            continue;
          }
          this._sentQueryQueue.push(query2);
        }
        if (this.readyForQuery && !this._activeQuery && this._sentQueryQueue.length > 0) {
          this._activeQuery = this._sentQueryQueue.shift();
          this.readyForQuery = false;
        }
        if (!this._activeQuery && this._sentQueryQueue.length === 0 && this._queryQueue.length === 0 && this.hasExecuted) {
          this.emit("drain");
        }
      }
      query(config, values, callback) {
        let query2;
        let result;
        if (config == null) {
          throw new TypeError("Client was passed a null or undefined query");
        }
        if (typeof config.submit === "function") {
          result = query2 = config;
          if (!query2.callback) {
            if (typeof values === "function") {
              query2.callback = values;
            } else if (callback) {
              query2.callback = callback;
            }
          }
        } else {
          query2 = new Query2(config, values, callback);
          if (!query2.callback) {
            result = new this._Promise((resolve, reject) => {
              query2.callback = (err2, res) => err2 ? reject(err2) : resolve(res);
            }).catch((err2) => {
              Error.captureStackTrace(err2);
              throw err2;
            });
          } else if (typeof query2.callback !== "function") {
            throw new TypeError("callback is not a function");
          }
        }
        const readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        if (readTimeout) {
          const queryCallback = query2.callback || (() => {
          });
          const readTimeoutTimer = setTimeout(() => {
            const error = new Error("Query read timeout");
            process.nextTick(() => {
              query2.handleError(error, this.connection);
            });
            queryCallback(error);
            query2.callback = () => {
            };
            const index = this._queryQueue.indexOf(query2);
            if (index > -1) {
              this._queryQueue.splice(index, 1);
            } else if (this.pipeline) {
              this.connection.stream.destroy();
              return;
            }
            this._pulseQueryQueue();
          }, readTimeout);
          query2.callback = (err2, res) => {
            clearTimeout(readTimeoutTimer);
            queryCallback(err2, res);
          };
        }
        if (this.binary && !query2.binary) {
          query2.binary = true;
        }
        if (query2._result && !query2._result._types) {
          query2._result._types = this._types;
        }
        if (this.pipeline) {
          const portalQuery = typeof config.submit === "function" && !(query2 instanceof Query2) ? "Custom query classes such as pg-cursor and pg-query-stream are" : query2.rows ? "The `rows` option is" : null;
          if (portalQuery) {
            process.nextTick(() => {
              query2.handleError(new Error(`${portalQuery} not supported in pipeline mode`), this.connection);
            });
            return result;
          }
        }
        if (!this._queryable) {
          process.nextTick(() => {
            query2.handleError(new Error("Client has encountered a connection error and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._ending) {
          process.nextTick(() => {
            query2.handleError(new Error("Client was closed and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._queryQueue.length > 0 && !this.pipeline) {
          queryQueueLengthDeprecationNotice();
        }
        this._queryQueue.push(query2);
        this._pulseQueryQueue();
        return result;
      }
      ref() {
        this.connection.ref();
      }
      unref() {
        this.connection.unref();
      }
      getTransactionStatus() {
        return this._txStatus;
      }
      end(cb) {
        this._ending = true;
        if (!this.connection._connecting || this._ended) {
          if (cb) {
            cb();
            return;
          } else {
            return this._Promise.resolve();
          }
        }
        if (!this._queryable) {
          this.connection.stream.destroy();
        } else if (this.pipeline && (this._getActiveQuery() || this._sentQueryQueue.length > 0 || this._queryQueue.length > 0)) {
          this.once("drain", () => this.connection.end());
        } else if (this._getActiveQuery()) {
          this.connection.stream.destroy();
        } else {
          this.connection.end();
        }
        if (cb) {
          this.connection.once("end", cb);
        } else {
          return new this._Promise((resolve) => {
            this.connection.once("end", resolve);
          });
        }
      }
      get queryQueue() {
        queryQueueDeprecationNotice();
        return this._queryQueue;
      }
    };
    Client2.Query = Query2;
    module2.exports = Client2;
  }
});

// node_modules/pg-pool/index.js
var require_pg_pool = __commonJS({
  "node_modules/pg-pool/index.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var NOOP = function() {
    };
    var removeWhere = (list, predicate) => {
      const i = list.findIndex(predicate);
      return i === -1 ? void 0 : list.splice(i, 1)[0];
    };
    var IdleItem = class {
      constructor(client, idleListener, timeoutId) {
        this.client = client;
        this.idleListener = idleListener;
        this.timeoutId = timeoutId;
      }
    };
    var PendingItem = class {
      constructor(callback) {
        this.callback = callback;
      }
    };
    function throwOnDoubleRelease() {
      throw new Error("Release called on client which has already been released to the pool.");
    }
    function promisify(Promise2, callback) {
      if (callback) {
        return { callback, result: void 0 };
      }
      let rej;
      let res;
      const cb = function(err2, client) {
        err2 ? rej(err2) : res(client);
      };
      const result = new Promise2(function(resolve, reject) {
        res = resolve;
        rej = reject;
      }).catch((err2) => {
        Error.captureStackTrace(err2);
        throw err2;
      });
      return { callback: cb, result };
    }
    function makeIdleListener(pool3, client) {
      return function idleListener(err2) {
        err2.client = client;
        client.removeListener("error", idleListener);
        client.on("error", () => {
          pool3.log("additional client error after disconnection due to error", err2);
        });
        pool3._remove(client);
        pool3.emit("error", err2, client);
      };
    }
    var Pool2 = class extends EventEmitter {
      constructor(options, Client2) {
        super();
        this.options = Object.assign({}, options);
        if (options != null && "password" in options) {
          Object.defineProperty(this.options, "password", {
            configurable: true,
            enumerable: false,
            writable: true,
            value: options.password
          });
        }
        if (options != null && options.ssl && options.ssl.key) {
          Object.defineProperty(this.options.ssl, "key", {
            enumerable: false
          });
        }
        this.options.max = this.options.max || this.options.poolSize || 10;
        this.options.min = this.options.min || 0;
        this.options.maxUses = this.options.maxUses || Infinity;
        this.options.allowExitOnIdle = this.options.allowExitOnIdle || false;
        this.options.maxLifetimeSeconds = this.options.maxLifetimeSeconds || 0;
        this.log = this.options.log || function() {
        };
        this.Client = this.options.Client || Client2 || require_lib2().Client;
        this.Promise = this.options.Promise || global.Promise;
        if (typeof this.options.idleTimeoutMillis === "undefined") {
          this.options.idleTimeoutMillis = 1e4;
        }
        this._clients = [];
        this._idle = [];
        this._expired = /* @__PURE__ */ new WeakSet();
        this._pendingQueue = [];
        this._endCallback = void 0;
        this.ending = false;
        this.ended = false;
      }
      _promiseTry(f) {
        const Promise2 = this.Promise;
        if (typeof Promise2.try === "function") {
          return Promise2.try(f);
        }
        return new Promise2((resolve) => resolve(f()));
      }
      _isFull() {
        return this._clients.length >= this.options.max;
      }
      _isAboveMin() {
        return this._clients.length > this.options.min;
      }
      _pulseQueue() {
        this.log("pulse queue");
        if (this.ended) {
          this.log("pulse queue ended");
          return;
        }
        if (this.ending) {
          this.log("pulse queue on ending");
          if (this._idle.length) {
            this._idle.slice().map((item) => {
              this._remove(item.client);
            });
          }
          if (!this._clients.length) {
            this.ended = true;
            this._endCallback();
          }
          return;
        }
        if (!this._pendingQueue.length) {
          this.log("no queued requests");
          return;
        }
        if (!this._idle.length && this._isFull()) {
          return;
        }
        const pendingItem = this._pendingQueue.shift();
        if (this._idle.length) {
          const idleItem = this._idle.pop();
          clearTimeout(idleItem.timeoutId);
          const client = idleItem.client;
          client.ref && client.ref();
          const idleListener = idleItem.idleListener;
          return this._acquireClient(client, pendingItem, idleListener, false);
        }
        if (!this._isFull()) {
          return this.newClient(pendingItem);
        }
        throw new Error("unexpected condition");
      }
      _remove(client, callback) {
        const removed = removeWhere(this._idle, (item) => item.client === client);
        if (removed !== void 0) {
          clearTimeout(removed.timeoutId);
        }
        this._clients = this._clients.filter((c) => c !== client);
        const context = this;
        client.end(() => {
          context.emit("remove", client);
          if (typeof callback === "function") {
            callback();
          }
        });
      }
      connect(cb) {
        if (this.ending) {
          const err2 = new Error("Cannot use a pool after calling end on the pool");
          return cb ? cb(err2) : this.Promise.reject(err2);
        }
        const response = promisify(this.Promise, cb);
        const result = response.result;
        if (this._isFull() || this._idle.length) {
          if (this._idle.length) {
            process.nextTick(() => this._pulseQueue());
          }
          if (!this.options.connectionTimeoutMillis) {
            this._pendingQueue.push(new PendingItem(response.callback));
            return result;
          }
          const queueCallback = (err2, res, done) => {
            clearTimeout(tid);
            response.callback(err2, res, done);
          };
          const pendingItem = new PendingItem(queueCallback);
          const tid = setTimeout(() => {
            removeWhere(this._pendingQueue, (i) => i.callback === queueCallback);
            pendingItem.timedOut = true;
            response.callback(new Error("timeout exceeded when trying to connect"));
          }, this.options.connectionTimeoutMillis);
          if (tid.unref) {
            tid.unref();
          }
          this._pendingQueue.push(pendingItem);
          return result;
        }
        this.newClient(new PendingItem(response.callback));
        return result;
      }
      newClient(pendingItem) {
        const client = new this.Client(this.options);
        this._clients.push(client);
        const idleListener = makeIdleListener(this, client);
        this.log("checking client timeout");
        let tid;
        let timeoutHit = false;
        if (this.options.connectionTimeoutMillis) {
          tid = setTimeout(() => {
            if (client.connection) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.connection.stream.destroy();
            } else if (!client.isConnected()) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.end();
            }
          }, this.options.connectionTimeoutMillis);
        }
        this.log("connecting new client");
        client.connect((err2) => {
          if (tid) {
            clearTimeout(tid);
          }
          client.on("error", idleListener);
          if (err2) {
            this.log("client failed to connect", err2);
            this._clients = this._clients.filter((c) => c !== client);
            if (timeoutHit) {
              err2 = new Error("Connection terminated due to connection timeout", { cause: err2 });
            }
            this._pulseQueue();
            if (!pendingItem.timedOut) {
              pendingItem.callback(err2, void 0, NOOP);
            }
          } else {
            this.log("new client connected");
            if (this.options.onConnect) {
              this._promiseTry(() => this.options.onConnect(client)).then(
                () => {
                  this._afterConnect(client, pendingItem, idleListener);
                },
                (hookErr) => {
                  this._clients = this._clients.filter((c) => c !== client);
                  client.end(() => {
                    this._pulseQueue();
                    if (!pendingItem.timedOut) {
                      pendingItem.callback(hookErr, void 0, NOOP);
                    }
                  });
                }
              );
              return;
            }
            return this._afterConnect(client, pendingItem, idleListener);
          }
        });
      }
      _afterConnect(client, pendingItem, idleListener) {
        if (this.options.maxLifetimeSeconds !== 0) {
          const maxLifetimeTimeout = setTimeout(() => {
            this.log("ending client due to expired lifetime");
            this._expired.add(client);
            const idleIndex = this._idle.findIndex((idleItem) => idleItem.client === client);
            if (idleIndex !== -1) {
              this._acquireClient(
                client,
                new PendingItem((err2, client2, clientRelease) => clientRelease()),
                idleListener,
                false
              );
            }
          }, this.options.maxLifetimeSeconds * 1e3);
          maxLifetimeTimeout.unref();
          client.once("end", () => clearTimeout(maxLifetimeTimeout));
        }
        return this._acquireClient(client, pendingItem, idleListener, true);
      }
      // acquire a client for a pending work item
      _acquireClient(client, pendingItem, idleListener, isNew) {
        if (isNew) {
          this.emit("connect", client);
        }
        this.emit("acquire", client);
        client.release = this._releaseOnce(client, idleListener);
        client.removeListener("error", idleListener);
        if (!pendingItem.timedOut) {
          if (isNew && this.options.verify) {
            this.options.verify(client, (err2) => {
              if (err2) {
                client.release(err2);
                return pendingItem.callback(err2, void 0, NOOP);
              }
              pendingItem.callback(void 0, client, client.release);
            });
          } else {
            pendingItem.callback(void 0, client, client.release);
          }
        } else {
          if (isNew && this.options.verify) {
            this.options.verify(client, client.release);
          } else {
            client.release();
          }
        }
      }
      // returns a function that wraps _release and throws if called more than once
      _releaseOnce(client, idleListener) {
        let released = false;
        return (err2) => {
          if (released) {
            throwOnDoubleRelease();
          }
          released = true;
          this._release(client, idleListener, err2);
        };
      }
      // release a client back to the poll, include an error
      // to remove it from the pool
      _release(client, idleListener, err2) {
        client.on("error", idleListener);
        client._poolUseCount = (client._poolUseCount || 0) + 1;
        this.emit("release", err2, client);
        if (err2 || this.ending || !client._queryable || client._ending || client._poolUseCount >= this.options.maxUses) {
          if (client._poolUseCount >= this.options.maxUses) {
            this.log("remove expended client");
          }
          return this._remove(client, this._pulseQueue.bind(this));
        }
        const isExpired = this._expired.has(client);
        if (isExpired) {
          this.log("remove expired client");
          this._expired.delete(client);
          return this._remove(client, this._pulseQueue.bind(this));
        }
        let tid;
        if (this.options.idleTimeoutMillis && this._isAboveMin()) {
          tid = setTimeout(() => {
            if (this._isAboveMin()) {
              this.log("remove idle client");
              this._remove(client, this._pulseQueue.bind(this));
            }
          }, this.options.idleTimeoutMillis);
          if (this.options.allowExitOnIdle) {
            tid.unref();
          }
        }
        if (this.options.allowExitOnIdle) {
          client.unref();
        }
        this._idle.push(new IdleItem(client, idleListener, tid));
        this._pulseQueue();
      }
      query(text, values, cb) {
        if (typeof text === "function") {
          const response2 = promisify(this.Promise, text);
          setImmediate(function() {
            return response2.callback(new Error("Passing a function as the first parameter to pool.query is not supported"));
          });
          return response2.result;
        }
        if (typeof values === "function") {
          cb = values;
          values = void 0;
        }
        const response = promisify(this.Promise, cb);
        cb = response.callback;
        this.connect((err2, client) => {
          if (err2) {
            return cb(err2);
          }
          let clientReleased = false;
          const onError = (err3) => {
            if (clientReleased) {
              return;
            }
            clientReleased = true;
            client.release(err3);
            cb(err3);
          };
          client.once("error", onError);
          this.log("dispatching query");
          try {
            client.query(text, values, (err3, res) => {
              this.log("query dispatched");
              client.removeListener("error", onError);
              if (clientReleased) {
                return;
              }
              clientReleased = true;
              client.release(err3);
              if (err3) {
                return cb(err3);
              }
              return cb(void 0, res);
            });
          } catch (err3) {
            client.release(err3);
            return cb(err3);
          }
        });
        return response.result;
      }
      end(cb) {
        this.log("ending");
        if (this.ending) {
          const err2 = new Error("Called end on pool more than once");
          return cb ? cb(err2) : this.Promise.reject(err2);
        }
        this.ending = true;
        const promised = promisify(this.Promise, cb);
        this._endCallback = promised.callback;
        this._pulseQueue();
        return promised.result;
      }
      get waitingCount() {
        return this._pendingQueue.length;
      }
      get idleCount() {
        return this._idle.length;
      }
      get expiredCount() {
        return this._clients.reduce((acc, client) => acc + (this._expired.has(client) ? 1 : 0), 0);
      }
      get totalCount() {
        return this._clients.length;
      }
    };
    module2.exports = Pool2;
  }
});

// node_modules/pg/lib/native/query.js
var require_query2 = __commonJS({
  "node_modules/pg/lib/native/query.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var util = require("util");
    var utils = require_utils();
    var NativeQuery = module2.exports = function(config, values, callback) {
      EventEmitter.call(this);
      config = utils.normalizeQueryConfig(config, values, callback);
      this.text = config.text;
      this.values = config.values;
      this.name = config.name;
      this.queryMode = config.queryMode;
      this.callback = config.callback;
      this.state = "new";
      this._arrayMode = config.rowMode === "array";
      this._emitRowEvents = false;
      this.on(
        "newListener",
        function(event) {
          if (event === "row") this._emitRowEvents = true;
        }.bind(this)
      );
    };
    util.inherits(NativeQuery, EventEmitter);
    var errorFieldMap = {
      sqlState: "code",
      statementPosition: "position",
      messagePrimary: "message",
      messageDetail: "detail",
      messageHint: "hint",
      context: "where",
      schemaName: "schema",
      tableName: "table",
      columnName: "column",
      dataTypeName: "dataType",
      constraintName: "constraint",
      sourceFile: "file",
      sourceLine: "line",
      sourceFunction: "routine"
    };
    NativeQuery.prototype.handleError = function(err2) {
      const fields = this.native && this.native.pq.resultErrorFields();
      if (fields) {
        for (const key in fields) {
          const normalizedFieldName = errorFieldMap[key] || key;
          err2[normalizedFieldName] = fields[key];
        }
      }
      if (this.callback) {
        this.callback(err2);
      } else {
        this.emit("error", err2);
      }
      this.state = "error";
    };
    NativeQuery.prototype.then = function(onSuccess, onFailure) {
      return this._getPromise().then(onSuccess, onFailure);
    };
    NativeQuery.prototype.catch = function(callback) {
      return this._getPromise().catch(callback);
    };
    NativeQuery.prototype._getPromise = function() {
      if (this._promise) return this._promise;
      this._promise = new Promise(
        function(resolve, reject) {
          this._once("end", resolve);
          this._once("error", reject);
        }.bind(this)
      );
      return this._promise;
    };
    NativeQuery.prototype.submit = function(client) {
      this.state = "running";
      const self = this;
      this.native = client.native;
      client.native.arrayMode = this._arrayMode;
      let after = function(err2, rows, results) {
        client.native.arrayMode = false;
        setImmediate(function() {
          self.emit("_done");
        });
        if (err2) {
          return self.handleError(err2);
        }
        if (self._emitRowEvents) {
          if (results.length > 1) {
            rows.forEach((rowOfRows, i) => {
              rowOfRows.forEach((row) => {
                self.emit("row", row, results[i]);
              });
            });
          } else {
            rows.forEach(function(row) {
              self.emit("row", row, results);
            });
          }
        }
        self.state = "end";
        self.emit("end", results);
        if (self.callback) {
          self.callback(null, results);
        }
      };
      if (process.domain) {
        after = process.domain.bind(after);
      }
      if (this.name) {
        if (this.name.length > 63) {
          console.error("Warning! Postgres only supports 63 characters for query names.");
          console.error("You supplied %s (%s)", this.name, this.name.length);
          console.error("This can cause conflicts and silent errors executing queries");
        }
        const values = (this.values || []).map(utils.prepareValue);
        if (client.namedQueries[this.name] !== void 0) {
          if (this.text && client.namedQueries[this.name] !== this.text) {
            const err2 = new Error(`Prepared statements must be unique - '${this.name}' was used for a different statement`);
            return after(err2);
          }
          return client.native.execute(this.name, values, after);
        }
        return client.native.prepare(this.name, this.text, values.length, function(err2) {
          if (err2) return after(err2);
          client.namedQueries[self.name] = self.text;
          return self.native.execute(self.name, values, after);
        });
      } else if (this.values) {
        if (!Array.isArray(this.values)) {
          const err2 = new Error("Query values must be an array");
          return after(err2);
        }
        const vals = this.values.map(utils.prepareValue);
        client.native.query(this.text, vals, after);
      } else if (this.queryMode === "extended") {
        client.native.query(this.text, [], after);
      } else {
        client.native.query(this.text, after);
      }
    };
  }
});

// node_modules/pg/lib/native/client.js
var require_client2 = __commonJS({
  "node_modules/pg/lib/native/client.js"(exports2, module2) {
    var nodeUtils = require("util");
    var Native;
    try {
      Native = require("pg-native");
    } catch (e) {
      throw e;
    }
    var TypeOverrides2 = require_type_overrides();
    var EventEmitter = require("events").EventEmitter;
    var util = require("util");
    var ConnectionParameters = require_connection_parameters();
    var NativeQuery = require_query2();
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    var Client2 = module2.exports = function(config) {
      EventEmitter.call(this);
      config = config || {};
      this._Promise = config.Promise || global.Promise;
      this._types = new TypeOverrides2(config.types);
      this.native = new Native({
        types: this._types
      });
      this._queryQueue = [];
      this._ending = false;
      this._connecting = false;
      this._connected = false;
      this._queryable = true;
      this.pipeline = Boolean(config.pipeline);
      this._pipelineInFlight = false;
      const cp = this.connectionParameters = new ConnectionParameters(config);
      if (config.nativeConnectionString) cp.nativeConnectionString = config.nativeConnectionString;
      this.user = cp.user;
      Object.defineProperty(this, "password", {
        configurable: true,
        enumerable: false,
        writable: true,
        value: cp.password
      });
      this.database = cp.database;
      this.host = cp.host;
      this.port = cp.port;
      this.namedQueries = {};
    };
    Client2.Query = NativeQuery;
    util.inherits(Client2, EventEmitter);
    Client2.prototype._errorAllQueries = function(err2) {
      const enqueueError = (query2) => {
        process.nextTick(() => {
          query2.native = this.native;
          query2.handleError(err2);
        });
      };
      if (this._hasActiveQuery()) {
        enqueueError(this._activeQuery);
        this._activeQuery = null;
      }
      this._queryQueue.forEach(enqueueError);
      this._queryQueue.length = 0;
    };
    Client2.prototype._connect = function(cb) {
      const self = this;
      if (this._connecting) {
        process.nextTick(() => cb(new Error("Client has already been connected. You cannot reuse a client.")));
        return;
      }
      this._connecting = true;
      this.connectionParameters.getLibpqConnectionString(function(err2, conString) {
        if (self.connectionParameters.nativeConnectionString) conString = self.connectionParameters.nativeConnectionString;
        if (err2) return cb(err2);
        self.native.connect(conString, function(err3) {
          if (err3) {
            self.native.end();
            return cb(err3);
          }
          self._connected = true;
          self.native.on("error", function(err4) {
            self._queryable = false;
            self._errorAllQueries(err4);
            self.emit("error", err4);
          });
          self.native.on("notification", function(msg) {
            self.emit("notification", {
              channel: msg.relname,
              payload: msg.extra
            });
          });
          self.emit("connect");
          self._pulseQueryQueue(true);
          cb(null, this);
        });
      });
    };
    Client2.prototype.connect = function(callback) {
      if (callback) {
        this._connect(callback);
        return;
      }
      return new this._Promise((resolve, reject) => {
        this._connect((error) => {
          if (error) {
            reject(error);
          } else {
            resolve(this);
          }
        });
      });
    };
    Client2.prototype.query = function(config, values, callback) {
      let query2;
      let result;
      let readTimeout;
      let readTimeoutTimer;
      let queryCallback;
      if (config === null || config === void 0) {
        throw new TypeError("Client was passed a null or undefined query");
      } else if (typeof config.submit === "function") {
        readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        result = query2 = config;
        if (typeof values === "function") {
          config.callback = values;
        }
      } else {
        readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        query2 = new NativeQuery(config, values, callback);
        if (!query2.callback) {
          let resolveOut, rejectOut;
          result = new this._Promise((resolve, reject) => {
            resolveOut = resolve;
            rejectOut = reject;
          }).catch((err2) => {
            Error.captureStackTrace(err2);
            throw err2;
          });
          query2.callback = (err2, res) => err2 ? rejectOut(err2) : resolveOut(res);
        }
      }
      if (readTimeout) {
        queryCallback = query2.callback || (() => {
        });
        readTimeoutTimer = setTimeout(() => {
          const error = new Error("Query read timeout");
          process.nextTick(() => {
            query2.handleError(error, this.connection);
          });
          queryCallback(error);
          query2.callback = () => {
          };
          const index = this._queryQueue.indexOf(query2);
          if (index > -1) {
            this._queryQueue.splice(index, 1);
          }
          this._pulseQueryQueue();
        }, readTimeout);
        query2.callback = (err2, res) => {
          clearTimeout(readTimeoutTimer);
          queryCallback(err2, res);
        };
      }
      if (!this._queryable) {
        query2.native = this.native;
        process.nextTick(() => {
          query2.handleError(new Error("Client has encountered a connection error and is not queryable"));
        });
        return result;
      }
      if (this._ending) {
        query2.native = this.native;
        process.nextTick(() => {
          query2.handleError(new Error("Client was closed and is not queryable"));
        });
        return result;
      }
      if (this._queryQueue.length > 0 && !this.pipeline) {
        queryQueueLengthDeprecationNotice();
      }
      this._queryQueue.push(query2);
      this._pulseQueryQueue();
      return result;
    };
    Client2.prototype.end = function(cb) {
      const self = this;
      this._ending = true;
      if (this._connecting && !this._connected) {
        this.once("connect", () => {
          this.end(() => {
          });
        });
      }
      let result;
      if (!cb) {
        result = new this._Promise(function(resolve, reject) {
          cb = (err2) => err2 ? reject(err2) : resolve();
        });
      }
      const doEnd = function() {
        self.native.end(function() {
          self._connected = false;
          self._errorAllQueries(new Error("Connection terminated"));
          process.nextTick(() => {
            self.emit("end");
            if (cb) cb();
          });
        });
      };
      if (this.pipeline && (this._pipelineInFlight || this._queryQueue.length > 0)) {
        this.once("drain", doEnd);
      } else {
        doEnd();
      }
      return result;
    };
    Client2.prototype._hasActiveQuery = function() {
      return this._activeQuery && this._activeQuery.state !== "error" && this._activeQuery.state !== "end";
    };
    Client2.prototype._pulseQueryQueue = function(initialConnection) {
      if (!this._connected) {
        return;
      }
      if (this.pipeline && !initialConnection) {
        return this._pulsePipelinedQueryQueue();
      }
      if (this._hasActiveQuery()) {
        return;
      }
      const query2 = this._queryQueue.shift();
      if (!query2) {
        if (!initialConnection) {
          this.emit("drain");
        }
        return;
      }
      this._activeQuery = query2;
      query2.submit(this);
      const self = this;
      query2.once("_done", function() {
        self._pulseQueryQueue();
      });
    };
    Client2.prototype._pulsePipelinedQueryQueue = function() {
      if (!this._connected || this._pipelineInFlight) {
        return;
      }
      if (this._queryQueue.length === 0) {
        if (this.hasExecuted) {
          this.emit("drain");
        }
        return;
      }
      this._pipelineInFlight = true;
      const self = this;
      const queries = [];
      const nativeQueries = [];
      const utils = require_utils();
      while (this._queryQueue.length > 0) {
        const query2 = this._queryQueue.shift();
        this.hasExecuted = true;
        nativeQueries.push(query2);
        const values = query2.values ? query2.values.map(utils.prepareValue) : null;
        const pipelineEntry = { text: query2.text, name: query2.name, arrayMode: query2._arrayMode };
        if (values) {
          pipelineEntry.values = values;
        }
        if (query2.name && this.namedQueries[query2.name]) {
          pipelineEntry._alreadyPrepared = true;
        }
        queries.push(pipelineEntry);
      }
      this.native.pipeline(queries, function(err2, results) {
        self._pipelineInFlight = false;
        if (err2) {
          self._connected = false;
          self._queryable = false;
          for (let i = 0; i < nativeQueries.length; i++) {
            const q2 = nativeQueries[i];
            q2.native = self.native;
            q2.handleError(err2);
          }
          self._errorAllQueries(err2);
          self.emit("error", err2);
          self.emit("end");
          return;
        }
        for (let i = 0; i < nativeQueries.length; i++) {
          const q2 = nativeQueries[i];
          const r = results[i];
          q2.native = self.native;
          if (r.err) {
            q2.handleError(r.err);
          } else {
            if (q2.name) {
              self.namedQueries[q2.name] = q2.text;
            }
            q2.state = "end";
            q2.emit("end", r.result);
            if (q2.callback) {
              q2.callback(null, r.result);
            }
          }
          setImmediate(function() {
            q2.emit("_done");
          });
        }
        self._pulsePipelinedQueryQueue();
      });
    };
    Client2.prototype.cancel = function(query2) {
      if (this._activeQuery === query2) {
        this.native.cancel(function() {
        });
      } else if (this._queryQueue.indexOf(query2) !== -1) {
        this._queryQueue.splice(this._queryQueue.indexOf(query2), 1);
      }
    };
    Client2.prototype.ref = function() {
    };
    Client2.prototype.unref = function() {
    };
    Client2.prototype.setTypeParser = function(oid, format, parseFn) {
      return this._types.setTypeParser(oid, format, parseFn);
    };
    Client2.prototype.getTypeParser = function(oid, format) {
      return this._types.getTypeParser(oid, format);
    };
    Client2.prototype.isConnected = function() {
      return this._connected;
    };
    Client2.prototype.getTransactionStatus = function() {
      return this.native.getTransactionStatus();
    };
  }
});

// node_modules/pg/lib/native/index.js
var require_native = __commonJS({
  "node_modules/pg/lib/native/index.js"(exports2, module2) {
    "use strict";
    module2.exports = require_client2();
  }
});

// node_modules/pg/lib/index.js
var require_lib2 = __commonJS({
  "node_modules/pg/lib/index.js"(exports2, module2) {
    "use strict";
    var Client2 = require_client();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var Result2 = require_result();
    var utils = require_utils();
    var Pool2 = require_pg_pool();
    var TypeOverrides2 = require_type_overrides();
    var { DatabaseError: DatabaseError2 } = require_dist();
    var { escapeIdentifier: escapeIdentifier2, escapeLiteral: escapeLiteral2 } = require_utils();
    var poolFactory = (Client3) => {
      return class BoundPool extends Pool2 {
        constructor(options) {
          super(options, Client3);
        }
      };
    };
    var PG = function(clientConstructor2) {
      this.defaults = defaults2;
      this.Client = clientConstructor2;
      this.Query = this.Client.Query;
      this.Pool = poolFactory(this.Client);
      this._pools = [];
      this.Connection = Connection2;
      this.types = require_pg_types();
      this.DatabaseError = DatabaseError2;
      this.TypeOverrides = TypeOverrides2;
      this.escapeIdentifier = escapeIdentifier2;
      this.escapeLiteral = escapeLiteral2;
      this.Result = Result2;
      this.utils = utils;
    };
    var clientConstructor = Client2;
    var forceNative = false;
    try {
      forceNative = !!process.env.NODE_PG_FORCE_NATIVE;
    } catch {
    }
    if (forceNative) {
      clientConstructor = require_native();
    }
    module2.exports = new PG(clientConstructor);
    Object.defineProperty(module2.exports, "native", {
      configurable: true,
      enumerable: false,
      get() {
        let native = null;
        try {
          native = new PG(require_native());
        } catch (err2) {
          if (err2.code !== "MODULE_NOT_FOUND") {
            throw err2;
          }
        }
        Object.defineProperty(module2.exports, "native", {
          value: native
        });
        return native;
      }
    });
  }
});

// api/cloudbase.ts
var cloudbase_exports = {};
__export(cloudbase_exports, {
  main: () => main
});
module.exports = __toCommonJS(cloudbase_exports);
var import_node_https = __toESM(require("node:https"), 1);
var import_node_url = require("node:url");

// api/handlers.ts
var import_node_crypto = require("node:crypto");

// node_modules/pg/esm/index.mjs
var import_lib = __toESM(require_lib2(), 1);
var Client = import_lib.default.Client;
var Pool = import_lib.default.Pool;
var Connection = import_lib.default.Connection;
var types = import_lib.default.types;
var Query = import_lib.default.Query;
var DatabaseError = import_lib.default.DatabaseError;
var escapeIdentifier = import_lib.default.escapeIdentifier;
var escapeLiteral = import_lib.default.escapeLiteral;
var Result = import_lib.default.Result;
var TypeOverrides = import_lib.default.TypeOverrides;
var defaults = import_lib.default.defaults;
var esm_default = import_lib.default;

// api/db.ts
esm_default.types.setTypeParser(1082, (v) => v);
esm_default.types.setTypeParser(20, (v) => Number(v));
esm_default.types.setTypeParser(1700, (v) => Number(v));
var pool;
function db() {
  if (!pool) {
    const raw = process.env.DATABASE_URL ?? "";
    const useSsl = /sslmode=require|supabase/.test(raw);
    const connectionString = useSsl ? raw.replace(/([?&])sslmode=[^&]*(&?)/, (_, p1, p2) => p2 ? p1 : "").replace(/[?&]$/, "") : raw;
    pool = new esm_default.Pool({
      connectionString,
      max: 1,
      idleTimeoutMillis: 1e4,
      connectionTimeoutMillis: 3e3,
      statement_timeout: 5e3,
      query_timeout: 6e3,
      ssl: useSsl ? { rejectUnauthorized: false } : void 0
    });
  }
  return pool;
}
var q = async (sql, params = []) => (await db().query(sql, params)).rows;

// api/i18n.ts
var SEASON_TYPES = {
  "1": { en: "Preseason", zh: "\u5B63\u524D\u8D5B" },
  "2": { en: "Regular Season", zh: "\u5E38\u89C4\u8D5B" },
  "3": { en: "Postseason", zh: "\u5B63\u540E\u8D5B" },
  "5": { en: "Play-In", zh: "\u9644\u52A0\u8D5B" }
};
var INJURY_ZH = {
  Out: "\u7F3A\u9635",
  "Day-To-Day": "\u6BCF\u65E5\u89C2\u5BDF",
  Questionable: "\u51FA\u6218\u6210\u7591",
  Doubtful: "\u5927\u6982\u7387\u7F3A\u9635",
  Probable: "\u5927\u6982\u7387\u51FA\u6218",
  Suspension: "\u7981\u8D5B",
  "Injured Reserve": "\u4F24\u75C5\u540D\u5355",
  Active: "\u53EF\u51FA\u6218"
};
var STATUS_ZH = { scheduled: "\u672A\u5F00\u59CB", live: "\u8FDB\u884C\u4E2D", final: "\u5DF2\u7ED3\u675F", postponed: "\u5EF6\u671F", canceled: "\u53D6\u6D88" };
var STAT_LABELS = {
  gp: { en: "Games Played", zh: "\u51FA\u573A", abbr: "GP" },
  gs: { en: "Games Started", zh: "\u9996\u53D1", abbr: "GS" },
  min: { en: "Minutes", zh: "\u4E0A\u573A\u65F6\u95F4", abbr: "MIN" },
  pts: { en: "Points", zh: "\u5F97\u5206", abbr: "PTS" },
  reb: { en: "Rebounds", zh: "\u7BEE\u677F", abbr: "REB" },
  oreb: { en: "Offensive Rebounds", zh: "\u524D\u573A\u7BEE\u677F", abbr: "OREB" },
  dreb: { en: "Defensive Rebounds", zh: "\u540E\u573A\u7BEE\u677F", abbr: "DREB" },
  ast: { en: "Assists", zh: "\u52A9\u653B", abbr: "AST" },
  stl: { en: "Steals", zh: "\u62A2\u65AD", abbr: "STL" },
  blk: { en: "Blocks", zh: "\u76D6\u5E3D", abbr: "BLK" },
  tov: { en: "Turnovers", zh: "\u5931\u8BEF", abbr: "TO" },
  pf: { en: "Fouls", zh: "\u72AF\u89C4", abbr: "PF" },
  fgm: { en: "Field Goals Made", zh: "\u6295\u7BEE\u547D\u4E2D", abbr: "FGM" },
  fga: { en: "Field Goals Attempted", zh: "\u6295\u7BEE\u51FA\u624B", abbr: "FGA" },
  fg3m: { en: "3-Pointers Made", zh: "\u573A\u5747\u4E09\u5206\u547D\u4E2D", abbr: "3PM" },
  fg3a: { en: "3-Pointers Attempted", zh: "\u4E09\u5206\u51FA\u624B", abbr: "3PA" },
  ftm: { en: "Free Throws Made", zh: "\u7F5A\u7403\u547D\u4E2D", abbr: "FTM" },
  fta: { en: "Free Throws Attempted", zh: "\u7F5A\u7403\u51FA\u624B", abbr: "FTA" },
  fg_pct: { en: "Field Goal %", zh: "\u6295\u7BEE\u547D\u4E2D\u7387", abbr: "FG%" },
  fg3_pct: { en: "3-Point %", zh: "\u4E09\u5206\u547D\u4E2D\u7387", abbr: "3P%" },
  ft_pct: { en: "Free Throw %", zh: "\u7F5A\u7403\u547D\u4E2D\u7387", abbr: "FT%" },
  ts_pct: { en: "True Shooting %", zh: "\u771F\u5B9E\u547D\u4E2D\u7387", abbr: "TS%" },
  efg_pct: { en: "Effective FG %", zh: "\u6709\u6548\u547D\u4E2D\u7387", abbr: "eFG%" },
  pts_total: { en: "Total Points", zh: "\u603B\u5F97\u5206", abbr: "PTS" },
  reb_total: { en: "Total Rebounds", zh: "\u603B\u7BEE\u677F", abbr: "REB" },
  ast_total: { en: "Total Assists", zh: "\u603B\u52A9\u653B", abbr: "AST" },
  stl_total: { en: "Total Steals", zh: "\u603B\u62A2\u65AD", abbr: "STL" },
  blk_total: { en: "Total Blocks", zh: "\u603B\u76D6\u5E3D", abbr: "BLK" },
  fg3m_total: { en: "Total 3-Pointers Made", zh: "\u4E09\u5206\u603B\u547D\u4E2D\u6570", abbr: "3PM" },
  dd2: { en: "Double-Doubles", zh: "\u4E24\u53CC", abbr: "DD2" },
  td3: { en: "Triple-Doubles", zh: "\u4E09\u53CC", abbr: "TD3" },
  per: { en: "Player Efficiency Rating", zh: "PER\u6548\u7387\u503C", abbr: "PER" },
  nba_rating: { en: "NBA Rating", zh: "NBA\u8BC4\u5206", abbr: "RAT" },
  usage_rate: { en: "Usage Rate", zh: "\u7403\u6743\u4F7F\u7528\u7387", abbr: "USG%" },
  vorp: { en: "Value Over Replacement", zh: "VORP", abbr: "VORP" },
  ast_to: { en: "Assist/Turnover", zh: "\u52A9\u653B\u5931\u8BEF\u6BD4", abbr: "AST/TO" },
  stl_to: { en: "Steal/Turnover", zh: "\u62A2\u65AD\u5931\u8BEF\u6BD4", abbr: "STL/TO" },
  reb_rate: { en: "Rebound Rate", zh: "\u7BEE\u677F\u7387", abbr: "REB%" },
  pts_per_poss: { en: "Points per Possession", zh: "\u6BCF\u56DE\u5408\u5F97\u5206", abbr: "PPP" },
  plus_minus: { en: "Plus/Minus", zh: "\u6B63\u8D1F\u503C", abbr: "+/-" },
  fast_break_pts: { en: "Fast Break Points", zh: "\u5FEB\u653B\u5F97\u5206", abbr: "FBP" },
  pts_in_paint: { en: "Points in Paint", zh: "\u5185\u7EBF\u5F97\u5206", abbr: "PIP" },
  turnover_pts: { en: "Points off Turnovers", zh: "\u5229\u7528\u5931\u8BEF\u5F97\u5206", abbr: "POT" },
  largest_lead: { en: "Largest Lead", zh: "\u6700\u5927\u9886\u5148", abbr: "LL" }
};
var LEADER_CATS = [
  { key: "pts", col: "pts", type: "basic", kind: "per_game" },
  { key: "reb", col: "reb", type: "basic", kind: "per_game" },
  { key: "oreb", col: "oreb", type: "basic", kind: "per_game" },
  { key: "dreb", col: "dreb", type: "basic", kind: "per_game" },
  { key: "ast", col: "ast", type: "basic", kind: "per_game" },
  { key: "stl", col: "stl", type: "basic", kind: "per_game" },
  { key: "blk", col: "blk", type: "basic", kind: "per_game" },
  { key: "tov", col: "tov", type: "basic", kind: "per_game" },
  { key: "pf", col: "pf", type: "basic", kind: "per_game" },
  { key: "min", col: "min", type: "basic", kind: "per_game" },
  { key: "fg_pct", col: "fg_pct", type: "basic", kind: "pct", attempts: "fga >= 3" },
  { key: "fgm", col: "fgm", type: "basic", kind: "per_game" },
  { key: "fg3m_total", col: "fg3m_total", type: "basic", kind: "total" },
  { key: "fg3m", col: "fg3m", type: "basic", kind: "per_game" },
  { key: "fg3_pct", col: "fg3_pct", type: "basic", kind: "pct", attempts: "fg3a >= 1" },
  { key: "ft_pct", col: "ft_pct", type: "basic", kind: "pct", attempts: "fta >= 1" },
  { key: "ftm", col: "ftm", type: "basic", kind: "per_game" },
  { key: "dd2", col: "dd2", type: "basic", kind: "total" },
  { key: "td3", col: "td3", type: "basic", kind: "total" },
  { key: "pts_total", col: "pts_total", type: "basic", kind: "total" },
  { key: "per", col: "per", type: "advanced", kind: "per_game" },
  { key: "ts_pct", col: "ts_pct", type: "advanced", kind: "pct", attempts: "fga >= 3" },
  { key: "efg_pct", col: "efg_pct", type: "advanced", kind: "pct", attempts: "fga >= 3" },
  { key: "nba_rating", col: "nba_rating", type: "advanced", kind: "per_game" },
  { key: "usage_rate", col: "usage_rate", type: "advanced", kind: "per_game" },
  { key: "vorp", col: "vorp", type: "advanced", kind: "total" },
  { key: "ast_to", col: "ast_to", type: "advanced", kind: "per_game" },
  { key: "stl_to", col: "stl_to", type: "advanced", kind: "per_game" },
  { key: "reb_rate", col: "reb_rate", type: "advanced", kind: "per_game" },
  { key: "pts_per_poss", col: "pts_per_poss", type: "advanced", kind: "per_game" },
  { key: "plus_minus", col: "plus_minus", type: "advanced", kind: "per_game" }
];
var BASIC_AVG = ["gp", "gs", "min", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "fg_pct", "fg3_pct", "ft_pct", "pts_total", "reb_total", "ast_total", "stl_total", "blk_total", "fg3m_total", "dd2", "td3"];
var ADV = ["per", "ts_pct", "efg_pct", "nba_rating", "usage_rate", "vorp", "ast_to", "stl_to", "reb_rate", "pts_per_poss", "plus_minus"];

// sync/src/db.ts
var url = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5434/postgres";
var pool2 = new Pool({
  connectionString: url,
  max: 2,
  connectionTimeoutMillis: 1e4,
  idleTimeoutMillis: 3e4,
  ssl: /sslmode=require|supabase/.test(url) ? { rejectUnauthorized: false } : void 0
});
async function query(sql, params = []) {
  const res = await pool2.query(sql, params);
  return res.rows;
}
async function upsert(table, pk, row) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => {
    const v = row[c];
    return v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v;
  });
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
  const updates = cols.filter((c) => !pk.includes(c)).map((c) => `${c} = EXCLUDED.${c}`).join(", ");
  const conflict = pk.join(", ");
  const sql = updates ? `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO UPDATE SET ${updates}` : `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO NOTHING`;
  await pool2.query(sql, vals);
}

// sync/src/i18n-teams.ts
var NBA_TEAMS = [
  { id: 1, abbr: "ATL", name: "Atlanta Hawks", name_zh: "\u4E9A\u7279\u5170\u5927\u8001\u9E70", short_name: "Hawks", short_name_zh: "\u8001\u9E70", location: "Atlanta", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#E03A3E", alt_color: "#C1D32F" },
  { id: 2, abbr: "BOS", name: "Boston Celtics", name_zh: "\u6CE2\u58EB\u987F\u51EF\u5C14\u7279\u4EBA", short_name: "Celtics", short_name_zh: "\u51EF\u5C14\u7279\u4EBA", location: "Boston", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#007A33", alt_color: "#BA9653" },
  { id: 3, abbr: "BKN", name: "Brooklyn Nets", name_zh: "\u5E03\u9C81\u514B\u6797\u7BEE\u7F51", short_name: "Nets", short_name_zh: "\u7BEE\u7F51", location: "Brooklyn", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#000000", alt_color: "#FFFFFF" },
  { id: 4, abbr: "CHA", name: "Charlotte Hornets", name_zh: "\u590F\u6D1B\u7279\u9EC4\u8702", short_name: "Hornets", short_name_zh: "\u9EC4\u8702", location: "Charlotte", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#1D1160", alt_color: "#00788C" },
  { id: 5, abbr: "CHI", name: "Chicago Bulls", name_zh: "\u829D\u52A0\u54E5\u516C\u725B", short_name: "Bulls", short_name_zh: "\u516C\u725B", location: "Chicago", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#CE1141", alt_color: "#000000" },
  { id: 6, abbr: "CLE", name: "Cleveland Cavaliers", name_zh: "\u514B\u5229\u592B\u5170\u9A91\u58EB", short_name: "Cavaliers", short_name_zh: "\u9A91\u58EB", location: "Cleveland", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#860038", alt_color: "#FDBB30" },
  { id: 7, abbr: "DAL", name: "Dallas Mavericks", name_zh: "\u8FBE\u62C9\u65AF\u72EC\u884C\u4FA0", short_name: "Mavericks", short_name_zh: "\u72EC\u884C\u4FA0", location: "Dallas", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#00538C", alt_color: "#B8C4CA" },
  { id: 8, abbr: "DEN", name: "Denver Nuggets", name_zh: "\u4E39\u4F5B\u6398\u91D1", short_name: "Nuggets", short_name_zh: "\u6398\u91D1", location: "Denver", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#0E2240", alt_color: "#FEC524" },
  { id: 9, abbr: "DET", name: "Detroit Pistons", name_zh: "\u5E95\u7279\u5F8B\u6D3B\u585E", short_name: "Pistons", short_name_zh: "\u6D3B\u585E", location: "Detroit", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#C8102E", alt_color: "#1D42BA" },
  { id: 10, abbr: "GSW", name: "Golden State Warriors", name_zh: "\u91D1\u5DDE\u52C7\u58EB", short_name: "Warriors", short_name_zh: "\u52C7\u58EB", location: "Golden State", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#1D428A", alt_color: "#FFC72C" },
  { id: 11, abbr: "HOU", name: "Houston Rockets", name_zh: "\u4F11\u65AF\u987F\u706B\u7BAD", short_name: "Rockets", short_name_zh: "\u706B\u7BAD", location: "Houston", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#CE1141", alt_color: "#C4CED4" },
  { id: 12, abbr: "IND", name: "Indiana Pacers", name_zh: "\u5370\u7B2C\u5B89\u7EB3\u6B65\u884C\u8005", short_name: "Pacers", short_name_zh: "\u6B65\u884C\u8005", location: "Indiana", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#002D62", alt_color: "#FDBB30" },
  { id: 13, abbr: "LAC", name: "LA Clippers", name_zh: "\u6D1B\u6749\u77F6\u5FEB\u8239", short_name: "Clippers", short_name_zh: "\u5FEB\u8239", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#C8102E", alt_color: "#1D428A" },
  { id: 14, abbr: "LAL", name: "Los Angeles Lakers", name_zh: "\u6D1B\u6749\u77F6\u6E56\u4EBA", short_name: "Lakers", short_name_zh: "\u6E56\u4EBA", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#552583", alt_color: "#FDB927" },
  { id: 15, abbr: "MEM", name: "Memphis Grizzlies", name_zh: "\u5B5F\u83F2\u65AF\u7070\u718A", short_name: "Grizzlies", short_name_zh: "\u7070\u718A", location: "Memphis", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#5D76A9", alt_color: "#12173F" },
  { id: 16, abbr: "MIA", name: "Miami Heat", name_zh: "\u8FC8\u963F\u5BC6\u70ED\u706B", short_name: "Heat", short_name_zh: "\u70ED\u706B", location: "Miami", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#98002E", alt_color: "#F9A01B" },
  { id: 17, abbr: "MIL", name: "Milwaukee Bucks", name_zh: "\u5BC6\u5C14\u6C83\u57FA\u96C4\u9E7F", short_name: "Bucks", short_name_zh: "\u96C4\u9E7F", location: "Milwaukee", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#00471B", alt_color: "#EEE1C6" },
  { id: 18, abbr: "MIN", name: "Minnesota Timberwolves", name_zh: "\u660E\u5C3C\u82CF\u8FBE\u68EE\u6797\u72FC", short_name: "Timberwolves", short_name_zh: "\u68EE\u6797\u72FC", location: "Minnesota", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#0C2340", alt_color: "#236192" },
  { id: 19, abbr: "NOP", name: "New Orleans Pelicans", name_zh: "\u65B0\u5965\u5C14\u826F\u9E48\u9E55", short_name: "Pelicans", short_name_zh: "\u9E48\u9E55", location: "New Orleans", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#0C2340", alt_color: "#C8102E" },
  { id: 20, abbr: "NYK", name: "New York Knicks", name_zh: "\u7EBD\u7EA6\u5C3C\u514B\u65AF", short_name: "Knicks", short_name_zh: "\u5C3C\u514B\u65AF", location: "New York", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#006BB6", alt_color: "#F58426" },
  { id: 21, abbr: "OKC", name: "Oklahoma City Thunder", name_zh: "\u4FC4\u514B\u62C9\u8377\u9A6C\u57CE\u96F7\u9706", short_name: "Thunder", short_name_zh: "\u96F7\u9706", location: "Oklahoma City", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#007AC1", alt_color: "#EF3B24" },
  { id: 22, abbr: "ORL", name: "Orlando Magic", name_zh: "\u5965\u5170\u591A\u9B54\u672F", short_name: "Magic", short_name_zh: "\u9B54\u672F", location: "Orlando", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#0077C0", alt_color: "#C4CED4" },
  { id: 23, abbr: "PHI", name: "Philadelphia 76ers", name_zh: "\u8D39\u57CE76\u4EBA", short_name: "76ers", short_name_zh: "76\u4EBA", location: "Philadelphia", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#006BB6", alt_color: "#ED174C" },
  { id: 24, abbr: "PHX", name: "Phoenix Suns", name_zh: "\u83F2\u5C3C\u514B\u65AF\u592A\u9633", short_name: "Suns", short_name_zh: "\u592A\u9633", location: "Phoenix", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#1D1160", alt_color: "#E56020" },
  { id: 25, abbr: "POR", name: "Portland Trail Blazers", name_zh: "\u6CE2\u7279\u5170\u5F00\u62D3\u8005", short_name: "Trail Blazers", short_name_zh: "\u5F00\u62D3\u8005", location: "Portland", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#E03A3E", alt_color: "#000000" },
  { id: 26, abbr: "SAC", name: "Sacramento Kings", name_zh: "\u8428\u514B\u62C9\u95E8\u6258\u56FD\u738B", short_name: "Kings", short_name_zh: "\u56FD\u738B", location: "Sacramento", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#5A2D81", alt_color: "#63727A" },
  { id: 27, abbr: "SAS", name: "San Antonio Spurs", name_zh: "\u5723\u5B89\u4E1C\u5C3C\u5965\u9A6C\u523A", short_name: "Spurs", short_name_zh: "\u9A6C\u523A", location: "San Antonio", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#000000", alt_color: "#C4CED4" },
  { id: 28, abbr: "TOR", name: "Toronto Raptors", name_zh: "\u591A\u4F26\u591A\u731B\u9F99", short_name: "Raptors", short_name_zh: "\u731B\u9F99", location: "Toronto", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#CE1141", alt_color: "#000000" },
  { id: 29, abbr: "UTA", name: "Utah Jazz", name_zh: "\u72B9\u4ED6\u7235\u58EB", short_name: "Jazz", short_name_zh: "\u7235\u58EB", location: "Utah", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#002B5C", alt_color: "#F9A01B" },
  { id: 30, abbr: "WAS", name: "Washington Wizards", name_zh: "\u534E\u76DB\u987F\u5947\u624D", short_name: "Wizards", short_name_zh: "\u5947\u624D", location: "Washington", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#002B5C", alt_color: "#E31837" }
];
var ABBR_ALIAS = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS",
  PHO: "PHX",
  BRK: "BKN",
  CHO: "CHA"
};
function findTeamByAbbr(abbr) {
  const norm = ABBR_ALIAS[abbr.toUpperCase()] || abbr.toUpperCase();
  return NBA_TEAMS.find((t) => t.abbr === norm);
}
var POSITION_ZH = {
  PG: "\u63A7\u7403\u540E\u536B",
  SG: "\u5F97\u5206\u540E\u536B",
  SF: "\u5C0F\u524D\u950B",
  PF: "\u5927\u524D\u950B",
  C: "\u4E2D\u950B",
  G: "\u540E\u536B",
  F: "\u524D\u950B",
  "G-F": "\u950B\u536B\u6447\u6446",
  "F-G": "\u950B\u536B\u6447\u6446",
  "F-C": "\u950B\u7EBF/\u4E2D\u950B",
  "C-F": "\u950B\u7EBF/\u4E2D\u950B"
};
function posGroup(pos) {
  const p = (pos || "").toUpperCase();
  if (p.includes("C")) return "C";
  if (p.includes("F")) return "F";
  if (p.includes("G")) return "G";
  return null;
}
var INJURY_STATUS_ZH = {
  Out: "\u7F3A\u9635",
  "Day-To-Day": "\u6BCF\u65E5\u89C2\u5BDF",
  Questionable: "\u51FA\u6218\u6210\u7591",
  Doubtful: "\u5927\u6982\u7387\u7F3A\u9635",
  Probable: "\u5927\u6982\u7387\u51FA\u6218",
  Suspension: "\u7981\u8D5B"
};

// sync/src/providers/seed.ts
function addDaysStr(base, days) {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
var SEED_PLAYERS = [
  { id: "p1", abbr: "LAL", name: "LeBron James", nameZh: "\u52D2\u5E03\u6717\xB7\u8A79\u59C6\u65AF", first: "LeBron", last: "James", pos: "SF", jersey: "23", salary: 48728845 },
  { id: "p2", abbr: "LAL", name: "Anthony Davis", nameZh: "\u5B89\u4E1C\u5C3C\xB7\u6234\u7EF4\u65AF", first: "Anthony", last: "Davis", pos: "C", jersey: "3", salary: 43219440 },
  { id: "p3", abbr: "LAL", name: "Austin Reaves", nameZh: "\u5965\u65AF\u6C40\xB7\u91CC\u592B\u65AF", first: "Austin", last: "Reaves", pos: "SG", jersey: "15", salary: 12976362 },
  { id: "p4", abbr: "LAL", name: "D'Angelo Russell", nameZh: "\u4E39\u5409\u6D1B\xB7\u62C9\u585E\u5C14", first: "D'Angelo", last: "Russell", pos: "PG", jersey: "1", salary: 18692307 },
  { id: "p5", abbr: "LAL", name: "Rui Hachimura", nameZh: "\u516B\u6751\u5792", first: "Rui", last: "Hachimura", pos: "PF", jersey: "28", salary: 17e6 },
  { id: "p6", abbr: "BOS", name: "Jayson Tatum", nameZh: "\u6770\u68EE\xB7\u5854\u56FE\u59C6", first: "Jayson", last: "Tatum", pos: "SF", jersey: "0", salary: 34848340 },
  { id: "p7", abbr: "BOS", name: "Jaylen Brown", nameZh: "\u6770\u4F26\xB7\u5E03\u6717", first: "Jaylen", last: "Brown", pos: "SG", jersey: "7", salary: 49205800 },
  { id: "p8", abbr: "BOS", name: "Derrick White", nameZh: "\u5FB7\u91CC\u514B\xB7\u6000\u7279", first: "Derrick", last: "White", pos: "PG", jersey: "9", salary: 20071429 },
  { id: "p9", abbr: "BOS", name: "Kristaps Porzingis", nameZh: "\u514B\u91CC\u65AF\u5854\u666E\u65AF\xB7\u6CE2\u5C14\u6D25\u5409\u65AF", first: "Kristaps", last: "Porzingis", pos: "C", jersey: "8", salary: 29268293, injury: { status: "Day-To-Day", type: "Ankle", detail: "Left ankle sprain", returnDate: "2026-12-01" } },
  { id: "p10", abbr: "BOS", name: "Jrue Holiday", nameZh: "\u6731\xB7\u970D\u52D2\u8FEA", first: "Jrue", last: "Holiday", pos: "PG", jersey: "4", salary: 3e7 },
  { id: "p11", abbr: "GSW", name: "Stephen Curry", nameZh: "\u65AF\u8482\u82AC\xB7\u5E93\u91CC", first: "Stephen", last: "Curry", pos: "PG", jersey: "30", salary: 55761216 },
  { id: "p12", abbr: "GSW", name: "Draymond Green", nameZh: "\u5FB7\u96F7\u8499\u5FB7\xB7\u683C\u6797", first: "Draymond", last: "Green", pos: "PF", jersey: "23", salary: 24107143 },
  { id: "p13", abbr: "GSW", name: "Andrew Wiggins", nameZh: "\u5B89\u5FB7\u9C81\xB7\u5A01\u91D1\u65AF", first: "Andrew", last: "Wiggins", pos: "SF", jersey: "22", salary: 26276786 },
  { id: "p14", abbr: "OKC", name: "Shai Gilgeous-Alexander", nameZh: "\u8C22\u4F0A\xB7\u5409\u5C14\u6770\u65AF-\u4E9A\u5386\u5C71\u5927", first: "Shai", last: "Gilgeous-Alexander", pos: "PG", jersey: "2", salary: 35859950 },
  { id: "p15", abbr: "OKC", name: "Jalen Williams", nameZh: "\u6770\u4F26\xB7\u5A01\u5EC9\u59C6\u65AF", first: "Jalen", last: "Williams", pos: "SF", jersey: "8", salary: 4775760 },
  { id: "p16", abbr: "OKC", name: "Chet Holmgren", nameZh: "\u5207\u7279\xB7\u970D\u59C6\u683C\u4F26", first: "Chet", last: "Holmgren", pos: "C", jersey: "7", salary: 10880640, injury: { status: "Out", type: "Hip", detail: "Right iliac wing fracture", returnDate: "2027-01-15" } },
  { id: "p17", abbr: "DEN", name: "Nikola Jokic", nameZh: "\u5C3C\u53E4\u62C9\xB7\u7EA6\u57FA\u5947", first: "Nikola", last: "Jokic", pos: "C", jersey: "15", salary: 51415938 },
  { id: "p18", abbr: "DEN", name: "Jamal Murray", nameZh: "\u8D3E\u9A6C\u5C14\xB7\u7A46\u96F7", first: "Jamal", last: "Murray", pos: "PG", jersey: "27", salary: 36016200 },
  { id: "p19", abbr: "SAS", name: "Victor Wembanyama", nameZh: "\u7EF4\u514B\u6258\xB7\u6587\u73ED\u4E9A\u9A6C", first: "Victor", last: "Wembanyama", pos: "C", jersey: "1", salary: 12768960 },
  { id: "p20", abbr: "DAL", name: "Luka Doncic", nameZh: "\u5362\u5361\xB7\u4E1C\u5951\u5947", first: "Luka", last: "Doncic", pos: "PG", jersey: "77", salary: 43031940 },
  { id: "p21", abbr: "DAL", name: "Kyrie Irving", nameZh: "\u51EF\u91CC\xB7\u6B27\u6587", first: "Kyrie", last: "Irving", pos: "SG", jersey: "11", salary: 41e6 },
  { id: "p22", abbr: "MIL", name: "Giannis Antetokounmpo", nameZh: "\u626C\u5C3C\u65AF\xB7\u963F\u5FB7\u6258\u6606\u535A", first: "Giannis", last: "Antetokounmpo", pos: "PF", jersey: "34", salary: 48787676 },
  { id: "p23", abbr: "NYK", name: "Jalen Brunson", nameZh: "\u6770\u4F26\xB7\u5E03\u4F26\u68EE", first: "Jalen", last: "Brunson", pos: "PG", jersey: "11", salary: 24960001 },
  { id: "p24", abbr: "CLE", name: "Donovan Mitchell", nameZh: "\u591A\u8BFA\u4E07\xB7\u7C73\u5207\u5C14", first: "Donovan", last: "Mitchell", pos: "SG", jersey: "45", salary: 35410310 },
  { id: "p25", abbr: "MIN", name: "Anthony Edwards", nameZh: "\u5B89\u4E1C\u5C3C\xB7\u7231\u5FB7\u534E\u5179", first: "Anthony", last: "Edwards", pos: "SG", jersey: "5", salary: 42176400 },
  { id: "p26", abbr: "PHX", name: "Kevin Durant", nameZh: "\u51EF\u6587\xB7\u675C\u5170\u7279", first: "Kevin", last: "Durant", pos: "PF", jersey: "35", salary: 51179021 }
];
var SeedProvider = class {
  name = "seed";
  async fetchTeams() {
    const east = NBA_TEAMS.filter((t) => t.conference === "East");
    const west = NBA_TEAMS.filter((t) => t.conference === "West");
    const makeStanding = (idx, conf) => {
      const wins = Math.max(4, 16 - idx);
      const losses = 18 - wins;
      return {
        conf_rank: idx + 1,
        seed: idx + 1,
        wins,
        losses,
        win_pct: +(wins / (wins + losses)).toFixed(3),
        games_behind: +(idx * 0.5).toFixed(1),
        home: `${Math.ceil(wins / 2)}-${Math.floor(losses / 2)}`,
        away: `${Math.floor(wins / 2)}-${Math.ceil(losses / 2)}`,
        conf: `${Math.max(1, wins - 3)}-${Math.max(1, losses - 2)}`,
        div: `${Math.max(1, Math.floor(wins / 3))}-${Math.max(0, Math.floor(losses / 3))}`,
        last10: `${Math.min(10, wins)}-${10 - Math.min(10, wins)}`,
        streak: idx < 5 ? `W${5 - idx}` : `L${idx % 3 + 1}`,
        ppg: +(118.5 - idx * 0.6).toFixed(1),
        opp_ppg: +(109.2 + idx * 0.5).toFixed(1),
        diff: +(9.3 - idx * 1.1).toFixed(1),
        summary: `#${idx + 1} in ${conf}ern Conference`
      };
    };
    return NBA_TEAMS.map((t) => {
      const idx = (t.conference === "East" ? east : west).findIndex((x) => x.abbr === t.abbr);
      const st = makeStanding(idx, t.conference);
      return {
        externalId: t.abbr,
        abbr: t.abbr,
        venue: { name: `${t.short_name} Arena`, city: t.location, capacity: 19500 },
        coaches: [{ id: `c-${t.abbr}`, name: `${t.short_name} Head Coach`, role: "Head Coach", experience: 4 }],
        standing: st,
        recordSplits: {
          overall: { wins: st.wins, losses: st.losses, avgPointsFor: st.ppg, avgPointsAgainst: st.opp_ppg, differential: st.diff, playoffSeed: st.seed },
          home: { wins: Math.ceil(st.wins / 2), losses: Math.floor(st.losses / 2) },
          road: { wins: Math.floor(st.wins / 2), losses: Math.ceil(st.losses / 2) }
        }
      };
    });
  }
  async fetchPlayers() {
    return SEED_PLAYERS.map((p, idx) => ({
      externalId: p.id,
      teamAbbr: p.abbr,
      name: p.name,
      nameZh: p.nameZh,
      firstName: p.first,
      lastName: p.last,
      shortName: `${p.first[0]}. ${p.last}`,
      position: p.pos,
      jersey: p.jersey,
      salary: p.salary,
      isActive: true,
      injuryStatus: p.injury?.status,
      injury: p.injury ? {
        status: p.injury.status,
        type: p.injury.type,
        detail: p.injury.detail,
        return_date: p.injury.returnDate,
        date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
      } : void 0,
      bio: {
        height_in: 76 + idx % 10,
        height: `${Math.floor((76 + idx % 10) / 12)}' ${(76 + idx % 10) % 12}"`,
        weight_lb: 205 + idx % 5 * 12,
        weight: `${205 + idx % 5 * 12} lbs`,
        age: 23 + idx % 14,
        birth_date: `${1988 + idx % 14}-03-15`,
        birth_place: "USA",
        college: idx % 3 === 0 ? "Duke" : idx % 3 === 1 ? "Kentucky" : "Kansas",
        draft: { year: 2016 + idx % 8, round: 1, pick: idx % 15 + 1, team: p.abbr, display: `${2016 + idx % 8}: Rd 1, Pk ${idx % 15 + 1} (${p.abbr})` },
        experience: 2 + idx % 12,
        debut_year: 2016 + idx % 8
      },
      contracts: [
        { season: 2027, salary: p.salary, team_abbr: p.abbr },
        { season: 2026, salary: Math.round(p.salary * 0.93), team_abbr: p.abbr }
      ]
    }));
  }
  async fetchGames(_fromDate, _toDate) {
    const now = /* @__PURE__ */ new Date();
    const yesterday = addDaysStr(now, -1);
    const today = addDaysStr(now, 0);
    const tomorrow = addDaysStr(now, 1);
    return [
      {
        externalId: "g-final-1",
        season: 2027,
        seasonType: 2,
        gameDate: yesterday,
        startTime: `${yesterday}T23:30:00Z`,
        homeAbbr: "LAL",
        awayAbbr: "BOS",
        state: "final",
        status: "final",
        statusDetail: "Final",
        period: 4,
        clock: "0.0",
        homeScore: 118,
        awayScore: 114,
        homeRecord: "12-6",
        awayRecord: "14-4",
        linescores: { home: [28, 31, 29, 30], away: [30, 26, 28, 30] },
        leaders: {
          home: { pts: { player_id: 1, player_name: "LeBron James", name_zh: "\u52D2\u5E03\u6717\xB7\u8A79\u59C6\u65AF", value: "32" } },
          away: { pts: { player_id: 6, player_name: "Jayson Tatum", name_zh: "\u6770\u68EE\xB7\u5854\u56FE\u59C6", value: "30" } }
        },
        teamStats: [
          { home_away: "away", stats: { fieldGoalPct: "47.2", threePointPct: "36.8", totalRebounds: "42", assists: "25", turnovers: "11", fastBreakPoints: "14", pointsInPaint: "44" } },
          { home_away: "home", stats: { fieldGoalPct: "50.6", threePointPct: "39.4", totalRebounds: "46", assists: "28", turnovers: "9", fastBreakPoints: "18", pointsInPaint: "52" } }
        ],
        plays: [
          { seq: 1, id: "pl1", period: 1, clock: "11:42", type: "Jump Shot", text: "LeBron James makes 25-foot three point jumper", team_abbr: "LAL", scoring: true, away_score: 0, home_score: 3 },
          { seq: 2, id: "pl2", period: 4, clock: "00:18", type: "Driving Layup", text: "Anthony Davis makes driving layup", team_abbr: "LAL", scoring: true, away_score: 114, home_score: 118 }
        ],
        winProbability: [
          { seq: 1, home_win_pct: 52, tie_pct: 0 },
          { seq: 2, home_win_pct: 64.5, tie_pct: 0 },
          { seq: 3, home_win_pct: 96.8, tie_pct: 0 }
        ],
        meta: {
          venue: { name: "Crypto.com Arena", city: "Los Angeles", state: "CA" },
          attendance: 18997,
          broadcasts: [{ type: "TV", market: "National", station: "ESPN" }],
          officials: [{ name: "Scott Foster", position: "Crew Chief" }],
          odds: [{ provider: "Consensus", details: "BOS -2.5", spread: -2.5, over_under: 229.5 }],
          season_series: [{ summary: "LAL leads series 1-0" }]
        }
      },
      {
        externalId: "g-live-1",
        season: 2027,
        seasonType: 2,
        gameDate: today,
        startTime: `${today}T23:00:00Z`,
        homeAbbr: "GSW",
        awayAbbr: "OKC",
        state: "in",
        status: "live",
        statusDetail: "Q3 04:18",
        period: 3,
        clock: "04:18",
        homeScore: 84,
        awayScore: 86,
        homeRecord: "11-7",
        awayRecord: "15-3",
        linescores: { home: [27, 29, 28], away: [29, 27, 30] },
        leaders: {
          home: { pts: { player_id: 11, player_name: "Stephen Curry", name_zh: "\u65AF\u8482\u82AC\xB7\u5E93\u91CC", value: "26" } },
          away: { pts: { player_id: 14, player_name: "Shai Gilgeous-Alexander", name_zh: "\u8C22\u4F0A\xB7\u5409\u5C14\u6770\u65AF-\u4E9A\u5386\u5C71\u5927", value: "29" } }
        }
      },
      {
        externalId: "g-pre-1",
        season: 2027,
        seasonType: 2,
        gameDate: tomorrow,
        startTime: `${tomorrow}T01:00:00Z`,
        homeAbbr: "DEN",
        awayAbbr: "DAL",
        state: "pre",
        status: "scheduled",
        statusDetail: "Scheduled",
        period: 0,
        homeScore: 0,
        awayScore: 0,
        homeRecord: "12-6",
        awayRecord: "11-7",
        meta: {
          venue: { name: "Ball Arena", city: "Denver", state: "CO" },
          odds: [{ provider: "Consensus", details: "DEN -3.5", spread: -3.5, over_under: 234.5 }]
        }
      },
      {
        externalId: "g-pre-2",
        season: 2027,
        seasonType: 2,
        gameDate: tomorrow,
        startTime: `${tomorrow}T02:30:00Z`,
        homeAbbr: "SAS",
        awayAbbr: "MIN",
        state: "pre",
        status: "scheduled",
        statusDetail: "Scheduled",
        period: 0,
        homeScore: 0,
        awayScore: 0,
        homeRecord: "10-8",
        awayRecord: "11-7"
      }
    ];
  }
  async fetchGameDetail(gameExternalId) {
    if (gameExternalId === "g-final-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p1", teamAbbr: "LAL", starter: true, dnp: false, minutes: 36, pts: 32, reb: 8, oreb: 1, dreb: 7, ast: 10, stl: 1, blk: 1, tov: 3, pf: 2, fgm: 12, fga: 21, fg3m: 4, fg3a: 8, ftm: 4, fta: 5, plusMinus: 9 },
          { gameExternalId, playerExternalId: "p2", teamAbbr: "LAL", starter: true, dnp: false, minutes: 37, pts: 28, reb: 14, oreb: 4, dreb: 10, ast: 3, stl: 1, blk: 3, tov: 2, pf: 3, fgm: 11, fga: 19, fg3m: 1, fg3a: 2, ftm: 5, fta: 6, plusMinus: 7 },
          { gameExternalId, playerExternalId: "p3", teamAbbr: "LAL", starter: true, dnp: false, minutes: 32, pts: 18, reb: 4, oreb: 1, dreb: 3, ast: 6, stl: 1, blk: 0, tov: 1, pf: 2, fgm: 6, fga: 12, fg3m: 3, fg3a: 6, ftm: 3, fta: 3, plusMinus: 5 },
          { gameExternalId, playerExternalId: "p6", teamAbbr: "BOS", starter: true, dnp: false, minutes: 38, pts: 30, reb: 9, oreb: 2, dreb: 7, ast: 5, stl: 1, blk: 1, tov: 2, pf: 2, fgm: 10, fga: 22, fg3m: 4, fg3a: 10, ftm: 6, fta: 7, plusMinus: -4 },
          { gameExternalId, playerExternalId: "p7", teamAbbr: "BOS", starter: true, dnp: false, minutes: 35, pts: 25, reb: 5, oreb: 1, dreb: 4, ast: 4, stl: 2, blk: 0, tov: 3, pf: 3, fgm: 10, fga: 20, fg3m: 2, fg3a: 6, ftm: 3, fta: 4, plusMinus: -3 },
          { gameExternalId, playerExternalId: "p9", teamAbbr: "BOS", starter: false, dnp: true, dnpReason: "Injury/Illness - Left Ankle", minutes: 0, pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, plusMinus: 0 }
        ]
      };
    }
    if (gameExternalId === "g-live-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p11", teamAbbr: "GSW", starter: true, dnp: false, minutes: 26, pts: 26, reb: 4, oreb: 0, dreb: 4, ast: 6, stl: 1, blk: 0, tov: 2, pf: 1, fgm: 9, fga: 17, fg3m: 6, fg3a: 11, ftm: 2, fta: 2, plusMinus: -1 },
          { gameExternalId, playerExternalId: "p14", teamAbbr: "OKC", starter: true, dnp: false, minutes: 27, pts: 29, reb: 5, oreb: 1, dreb: 4, ast: 5, stl: 2, blk: 1, tov: 1, pf: 2, fgm: 10, fga: 18, fg3m: 2, fg3a: 4, ftm: 7, fta: 7, plusMinus: 3 }
        ]
      };
    }
    return { box: [] };
  }
};

// sync/src/providers/balldontlie.ts
var BASE = "https://api.balldontlie.io/v1";
var BallDontLieProvider = class {
  name = "balldontlie";
  apiKey;
  constructor(apiKey = process.env.BALLDONTLIE_API_KEY || "") {
    if (!apiKey) throw new Error("BALLDONTLIE_API_KEY is required for BallDontLieProvider");
    this.apiKey = apiKey;
  }
  async get(path2) {
    const res = await fetch(`${BASE}${path2}`, {
      headers: { Authorization: this.apiKey, Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`BallDontLie ${path2} -> HTTP ${res.status}`);
    return await res.json();
  }
  async fetchTeams() {
    const { data } = await this.get("/teams");
    return data.filter((t) => t.id <= 30).map((t) => ({
      externalId: String(t.id),
      abbr: t.abbreviation
    }));
  }
  async fetchPlayers() {
    const out = [];
    let cursor;
    for (let page = 0; page < 10; page++) {
      const qs = cursor ? `?per_page=100&cursor=${cursor}` : "?per_page=100";
      const res = await this.get(`/players${qs}`);
      for (const p of res.data) {
        out.push({
          externalId: String(p.id),
          teamAbbr: p.team?.abbreviation,
          name: `${p.first_name} ${p.last_name}`,
          firstName: p.first_name,
          lastName: p.last_name,
          shortName: `${p.first_name?.[0] || ""}. ${p.last_name}`,
          position: p.position || void 0,
          jersey: p.jersey_number || void 0,
          isActive: Boolean(p.team),
          bio: {
            height: p.height || null,
            weight: p.weight ? `${p.weight} lbs` : null,
            college: p.college || null,
            draft: p.draft_year ? { year: p.draft_year, round: p.draft_round, pick: p.draft_number } : null
          }
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const out = [];
    let cursor;
    for (let page = 0; page < 10; page++) {
      const qs = `?start_date=${fromDate}&end_date=${toDate}&per_page=100${cursor ? `&cursor=${cursor}` : ""}`;
      const res = await this.get(`/games${qs}`);
      for (const g of res.data) {
        const st = String(g.status || "").toLowerCase();
        const state = st === "final" ? "final" : g.period > 0 ? "in" : "pre";
        out.push({
          externalId: String(g.id),
          season: Number(g.season) + 1,
          // BDL uses start year (2026 -> 2027)
          seasonType: g.postseason ? 3 : 2,
          gameDate: String(g.date).slice(0, 10),
          startTime: g.datetime || `${String(g.date).slice(0, 10)}T23:00:00Z`,
          homeAbbr: g.home_team.abbreviation,
          awayAbbr: g.visitor_team.abbreviation,
          state,
          status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
          statusDetail: g.status,
          period: g.period || 0,
          clock: g.time || "",
          homeScore: g.home_team_score ?? 0,
          awayScore: g.visitor_team_score ?? 0
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }
  async fetchGameDetail(gameExternalId) {
    const res = await this.get(`/stats?game_ids[]=${gameExternalId}&per_page=100`);
    const box = res.data.map((s) => ({
      gameExternalId,
      playerExternalId: String(s.player.id),
      teamAbbr: s.team.abbreviation,
      starter: false,
      dnp: !s.min || s.min === "00" || s.min === "0",
      minutes: parseInt(String(s.min || "0"), 10) || 0,
      pts: s.pts ?? 0,
      reb: s.reb ?? 0,
      oreb: s.oreb ?? 0,
      dreb: s.dreb ?? 0,
      ast: s.ast ?? 0,
      stl: s.stl ?? 0,
      blk: s.blk ?? 0,
      tov: s.turnover ?? 0,
      pf: s.pf ?? 0,
      fgm: s.fgm ?? 0,
      fga: s.fga ?? 0,
      fg3m: s.fg3m ?? 0,
      fg3a: s.fg3a ?? 0,
      ftm: s.ftm ?? 0,
      fta: s.fta ?? 0,
      plusMinus: 0
    }));
    return { box };
  }
};

// sync/src/providers/nba-cdn.ts
var CDN_BASE = (process.env.NBA_PROXY_URL || "https://cdn.nba.com").replace(/\/$/, "");
var HEADERS = {
  Referer: "https://www.nba.com/",
  Origin: "https://www.nba.com",
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json"
};
function parseIsoMins(iso) {
  if (!iso) return 0;
  const m = /PT(\d+)M/.exec(iso);
  return m ? parseInt(m[1], 10) : 0;
}
var NbaCdnProvider = class {
  name = "nba_cdn";
  async get(path2) {
    const res = await fetch(`${CDN_BASE}${path2}`, { headers: HEADERS });
    if (!res.ok) throw new Error(`NBA CDN ${path2} -> HTTP ${res.status}`);
    return await res.json();
  }
  async fetchTeams() {
    return [];
  }
  async fetchPlayers() {
    return [];
  }
  async fetchGames(_fromDate, _toDate) {
    const data = await this.get("/static/json/liveData/scoreboard/todaysScoreboard_00.json");
    const sb = data?.scoreboard;
    if (!sb?.games) return [];
    const gameDate = sb.gameDate;
    return sb.games.map((g) => {
      const state = g.gameStatus === 3 ? "final" : g.gameStatus === 2 ? "in" : "pre";
      return {
        externalId: g.gameId,
        season: Number(String(gameDate).slice(0, 4)) + (Number(String(gameDate).slice(5, 7)) >= 10 ? 1 : 0),
        seasonType: 2,
        gameDate,
        startTime: g.gameTimeUTC,
        homeAbbr: g.homeTeam.teamTricode,
        awayAbbr: g.awayTeam.teamTricode,
        state,
        status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
        statusDetail: g.gameStatusText,
        period: g.period || 0,
        clock: g.gameClock || "",
        homeScore: g.homeTeam.score ?? 0,
        awayScore: g.awayTeam.score ?? 0,
        homeRecord: `${g.homeTeam.wins}-${g.homeTeam.losses}`,
        awayRecord: `${g.awayTeam.wins}-${g.awayTeam.losses}`,
        linescores: {
          home: (g.homeTeam.periods || []).map((p) => p.score),
          away: (g.awayTeam.periods || []).map((p) => p.score)
        }
      };
    });
  }
  async fetchGameDetail(gameExternalId) {
    const [boxJson, pbpJson] = await Promise.all([
      this.get(`/static/json/liveData/boxscore/boxscore_${gameExternalId}.json`),
      this.get(`/static/json/liveData/playbyplay/playbyplay_${gameExternalId}.json`).catch(() => null)
    ]);
    const g = boxJson?.game;
    if (!g) return { box: [] };
    const mapSide = (side) => (side?.players || []).map((p) => {
      const s = p.statistics || {};
      return {
        gameExternalId,
        playerExternalId: String(p.personId),
        teamAbbr: side.teamTricode,
        starter: p.starter === "1",
        dnp: p.played !== "1",
        dnpReason: p.notPlayingReason || void 0,
        minutes: parseIsoMins(s.minutes),
        pts: s.points ?? 0,
        reb: s.reboundsTotal ?? 0,
        oreb: s.reboundsOffensive ?? 0,
        dreb: s.reboundsDefensive ?? 0,
        ast: s.assists ?? 0,
        stl: s.steals ?? 0,
        blk: s.blocks ?? 0,
        tov: s.turnovers ?? 0,
        pf: s.foulsPersonal ?? 0,
        fgm: s.fieldGoalsMade ?? 0,
        fga: s.fieldGoalsAttempted ?? 0,
        fg3m: s.threePointersMade ?? 0,
        fg3a: s.threePointersAttempted ?? 0,
        ftm: s.freeThrowsMade ?? 0,
        fta: s.freeThrowsAttempted ?? 0,
        plusMinus: s.plusMinusPoints ?? 0
      };
    });
    const plays = (pbpJson?.game?.actions || []).map((a, i) => ({
      seq: a.orderNumber ?? i + 1,
      id: String(a.actionNumber ?? i + 1),
      period: a.period,
      clock: a.clock,
      type: a.actionType,
      text: a.description,
      scoring: Boolean(a.shotResult === "Made" || a.actionType === "freethrow"),
      away_score: Number(a.scoreAway || 0),
      home_score: Number(a.scoreHome || 0),
      wallclock: a.timeActual
    }));
    return {
      game: {
        plays,
        meta: {
          venue: g.arena ? { name: g.arena.arenaName, city: g.arena.arenaCity, state: g.arena.arenaState } : void 0,
          attendance: g.attendance || void 0,
          officials: (g.officials || []).map((o) => ({ name: o.name, position: o.assignment }))
        }
      },
      box: [...mapSide(g.awayTeam), ...mapSide(g.homeTeam)]
    };
  }
};

// sync/src/providers/hupu.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var IMG_DIR = import_node_path.default.resolve(__dirname, "../../../app/static/img/players");
var HEADERS2 = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
};
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var TEAM_BY_ZH = /* @__PURE__ */ new Map();
for (const t of NBA_TEAMS) {
  TEAM_BY_ZH.set(t.short_name_zh, t.abbr);
  TEAM_BY_ZH.set(t.name_zh, t.abbr);
}
TEAM_BY_ZH.set("\u72EC\u884C\u4FA0", "DAL");
TEAM_BY_ZH.set("\u5FEB\u8239", "LAC");
TEAM_BY_ZH.set("\u5F00\u62D3\u8005", "POR");
TEAM_BY_ZH.set("\u68EE\u6797\u72FC", "MIN");
TEAM_BY_ZH.set("76\u4EBA", "PHI");
function abbrFromZh(zh) {
  const clean = zh.replace(/\s+/g, "").trim();
  if (TEAM_BY_ZH.has(clean)) return TEAM_BY_ZH.get(clean);
  for (const [k, v] of TEAM_BY_ZH.entries()) {
    if (clean.includes(k)) return v;
  }
  return void 0;
}
var stripTags = (s) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
var parsePair = (s) => {
  const m = /(\d+)\s*-\s*(\d+)/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};
function dateRange(from, to) {
  const out = [];
  const d = /* @__PURE__ */ new Date(`${from}T00:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 15) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
var HupuProvider = class {
  name = "hupu";
  discoveredPlayers = /* @__PURE__ */ new Map();
  async getHtml(url2) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sleep(attempt === 1 ? 250 : 1200 * attempt);
      try {
        const res = await fetch(url2, { headers: HEADERS2, signal: AbortSignal.timeout(15e3) });
        if (!res.ok) throw new Error(`Hupu ${url2} -> HTTP ${res.status}`);
        return await res.text();
      } catch (err2) {
        lastErr = err2;
      }
    }
    throw lastErr;
  }
  async fetchTeams() {
    const html = await this.getHtml("https://nba.hupu.com/standings");
    const trs = html.match(/<tr[\s\S]*?<\/tr>/g) || [];
    const out = [];
    let currentConf = "East";
    for (const tr of trs) {
      const txt = stripTags(tr);
      if (txt.includes("\u4E1C\u90E8") && txt.includes("\u6392\u540D")) {
        currentConf = "East";
        continue;
      }
      if (txt.includes("\u897F\u90E8") && txt.includes("\u6392\u540D")) {
        currentConf = "West";
        continue;
      }
      const tds = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
      if (tds.length < 13) continue;
      const rank = parseInt(tds[0], 10);
      if (!Number.isFinite(rank)) continue;
      const abbr = abbrFromZh(tds[1]);
      if (!abbr) continue;
      const wins = parseInt(tds[2], 10) || 0;
      const losses = parseInt(tds[3], 10) || 0;
      const pct = parseFloat(tds[4].replace("%", "")) / 100;
      out.push({
        externalId: abbr,
        abbr,
        standing: {
          conf_rank: rank,
          seed: rank,
          wins,
          losses,
          win_pct: Number.isFinite(pct) ? +pct.toFixed(3) : 0,
          games_behind: parseFloat(tds[5]) || 0,
          home: tds[6],
          away: tds[7],
          div: tds[8],
          conf: tds[9],
          ppg: parseFloat(tds[10]) || null,
          opp_ppg: parseFloat(tds[11]) || null,
          diff: parseFloat(tds[12]) || null,
          streak: tds[13] || "-",
          summary: `#${rank} in ${currentConf}ern Conference`
        }
      });
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const toPlusOne = /* @__PURE__ */ new Date(`${toDate}T00:00:00Z`);
    toPlusOne.setUTCDate(toPlusOne.getUTCDate() + 1);
    const days = dateRange(fromDate, toPlusOne.toISOString().slice(0, 10));
    const byId = /* @__PURE__ */ new Map();
    for (const day of days) {
      const html = await this.getHtml(`https://nba.hupu.com/games/${day}`);
      const chunks = html.split('<div class="list_box">').slice(1);
      for (const chunk of chunks) {
        const txtBlocks = [...chunk.matchAll(/<div class="txt">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
        if (txtBlocks.length < 2) continue;
        const parseTxt = (block) => {
          const numM = /<span class="num[^"]*">\s*([^<]*)\s*<\/span>/.exec(block);
          const aM = /<a[^>]*>([^<]+)<\/a>/.exec(block);
          return { score: numM ? parseInt(numM[1], 10) : NaN, name: aM ? aM[1].trim() : "" };
        };
        const t1 = parseTxt(txtBlocks[0]);
        const t2 = parseTxt(txtBlocks[1]);
        if (!t1.name || !t2.name) continue;
        const boxM = /games\/boxscore\/(\d+)/.exec(chunk);
        const gameId = boxM ? boxM[1] : `${day}-${t1.name}-${t2.name}`;
        const score1 = t1.score;
        const abbr1 = abbrFromZh(t1.name);
        const score2 = t2.score;
        const abbr2 = abbrFromZh(t2.name);
        if (!abbr1 || !abbr2) continue;
        const statusM = /<div class="team_vs_b">[\s\S]*?<span class="b">([\s\S]*?)<\/span>/.exec(chunk);
        const statusTxt = statusM ? stripTags(statusM[1]) : "";
        const isFinal = statusTxt.includes("\u5DF2\u7ED3\u675F") || statusTxt.includes("Final");
        const hasScore = Number.isFinite(score1) && score1 > 0 || Number.isFinite(score2) && score2 > 0;
        const isLive = !isFinal && (hasScore || statusTxt.includes("\u8FDB\u884C\u4E2D") || statusTxt.includes("\u8282") || statusTxt.includes("\u52A0\u65F6") || statusTxt.includes("\u534A\u573A"));
        const state = isFinal ? "final" : isLive ? "in" : "pre";
        const timeM = /(\d{2}):(\d{2})/.exec(statusTxt);
        const startIso = timeM ? (/* @__PURE__ */ new Date(`${day}T${timeM[1]}:${timeM[2]}:00+08:00`)).toISOString() : `${day}T02:00:00Z`;
        const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(startIso));
        if (etDate < fromDate || etDate > toDate) continue;
        byId.set(gameId, {
          externalId: gameId,
          season: 2027,
          seasonType: 2,
          gameDate: etDate,
          startTime: startIso,
          awayAbbr: abbr1,
          homeAbbr: abbr2,
          state,
          status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
          statusDetail: state === "pre" ? "\u672A\u5F00\u59CB" : statusTxt || (state === "final" ? "\u5DF2\u7ED3\u675F" : "\u8FDB\u884C\u4E2D"),
          awayScore: Number.isFinite(score1) ? score1 : 0,
          homeScore: Number.isFinite(score2) ? score2 : 0
        });
      }
    }
    return Array.from(byId.values());
  }
  async fetchGameDetail(gameExternalId) {
    if (!/^\d+$/.test(gameExternalId)) return { box: [] };
    const html = await this.getHtml(`https://nba.hupu.com/games/boxscore/${gameExternalId}`);
    const box = [];
    const awayLines = [];
    const homeLines = [];
    const sections = html.split('<div class="table_list_live">');
    for (const tr of sections[0]?.match(/<tr[\s\S]*?<\/tr>/g) || []) {
      const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
      if (cells.length >= 5 && cells.length <= 8 && !tr.includes("/players/") && abbrFromZh(cells[0])) {
        const qs = cells.slice(1, -1).map((x) => parseInt(x, 10) || 0);
        if (!awayLines.length) awayLines.push(...qs);
        else if (!homeLines.length) homeLines.push(...qs);
      }
    }
    for (const sec of sections.slice(1)) {
      const h2M = /<h2[^>]*>([^<]+)<\/h2>/i.exec(sec);
      const secTeam = h2M ? abbrFromZh(h2M[1].replace(/（.*?）/g, "")) : void 0;
      if (!secTeam) continue;
      let isStarter = true;
      for (const tr of sec.match(/<tr[\s\S]*?<\/tr>/g) || []) {
        const txt = stripTags(tr);
        if (txt.includes("\u9996\u53D1")) {
          isStarter = true;
          continue;
        }
        if (txt.includes("\u66FF\u8865")) {
          isStarter = false;
          continue;
        }
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        const playerM = /nba\.hupu\.com\/players\/([a-z0-9-]+)-(\d+)\.html[^>]*>([^<]+)<\/a>/i.exec(tr);
        if (!playerM || cells.length < 15) continue;
        const [, slug, pid, nameZh] = playerM;
        const pos = cells[1] || void 0;
        const mins = parseInt(cells[2], 10) || 0;
        const [fgm, fga] = parsePair(cells[3]);
        const [fg3m, fg3a] = parsePair(cells[4]);
        const [ftm, fta] = parsePair(cells[5]);
        const oreb = parseInt(cells[6], 10) || 0;
        const dreb = parseInt(cells[7], 10) || 0;
        const reb = parseInt(cells[8], 10) || 0;
        const ast = parseInt(cells[9], 10) || 0;
        const pf = parseInt(cells[10], 10) || 0;
        const stl = parseInt(cells[11], 10) || 0;
        const tov = parseInt(cells[12], 10) || 0;
        const blk = parseInt(cells[13], 10) || 0;
        const pts = parseInt(cells[14], 10) || 0;
        const plusMinus = parseInt(cells[15], 10) || 0;
        const engGuess = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        if (!this.discoveredPlayers.has(pid)) {
          this.discoveredPlayers.set(pid, {
            externalId: pid,
            teamAbbr: secTeam,
            name: engGuess,
            nameZh: nameZh.trim(),
            shortName: nameZh.trim(),
            position: pos,
            isActive: true,
            bio: { hupu_slug: `${slug}-${pid}` }
          });
        }
        box.push({
          gameExternalId,
          playerExternalId: pid,
          teamAbbr: secTeam,
          starter: isStarter,
          dnp: mins === 0,
          minutes: mins,
          pts,
          reb,
          oreb,
          dreb,
          ast,
          stl,
          blk,
          tov,
          pf,
          fgm,
          fga,
          fg3m,
          fg3a,
          ftm,
          fta,
          plusMinus
        });
      }
    }
    const plays = [];
    try {
      const pbpHtml = await this.getHtml(`https://nba.hupu.com/games/playbyplay/${gameExternalId}`);
      const trs = pbpHtml.match(/<tr[\s\S]*?<\/tr>/g) || [];
      let period = 1;
      let seq = 0;
      for (const tr of trs) {
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        if (cells.length !== 4) continue;
        const [clock, teamZh, text, scoreStr] = cells;
        if (clock === "\u65F6\u95F4" || !text) continue;
        if (text.includes("\u7B2C\u4E8C\u8282\u5F00\u59CB")) period = 2;
        else if (text.includes("\u7B2C\u4E09\u8282\u5F00\u59CB")) period = 3;
        else if (text.includes("\u7B2C\u56DB\u8282\u5F00\u59CB")) period = 4;
        else if (text.includes("\u52A0\u65F6")) period = Math.max(5, period + (text.includes("\u5F00\u59CB") ? 1 : 0));
        const [awayScore, homeScore] = parsePair(scoreStr);
        seq++;
        plays.push({
          seq,
          id: `${gameExternalId}-${seq}`,
          period,
          clock,
          type: "play",
          text,
          team_abbr: abbrFromZh(teamZh) || null,
          scoring: text.includes("\u547D\u4E2D") || text.includes("\u7F5A\u7403"),
          away_score: awayScore,
          home_score: homeScore
        });
      }
    } catch (_) {
    }
    return {
      game: {
        ...awayLines.length || homeLines.length ? { linescores: { away: awayLines, home: homeLines } } : {},
        ...plays.length ? { plays } : {}
      },
      box
    };
  }
  async fetchPlayerProfile(slugAndId) {
    const html = await this.getHtml(`https://nba.hupu.com/players/${slugAndId}.html`);
    const imgM = /https?:\/\/gdc\.hupucdn\.com\/gdc\/nba\/players\/[^"'\s>]+/i.exec(html);
    let headshotUrl;
    if (imgM) {
      const pid = slugAndId.split("-").pop() || slugAndId;
      const file = `hupu-${pid}.jpg`;
      const dest = import_node_path.default.join(IMG_DIR, file);
      if (import_node_fs.default.existsSync(dest)) {
        headshotUrl = `/img/players/${file}`;
      } else {
        try {
          import_node_fs.default.mkdirSync(IMG_DIR, { recursive: true });
          const imgRes = await fetch(imgM[0], { headers: { ...HEADERS2, Referer: "https://nba.hupu.com/" } });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (buf.length > 500) {
              import_node_fs.default.writeFileSync(dest, buf);
              headshotUrl = `/img/players/${file}`;
            }
          }
        } catch (_) {
        }
      }
    }
    const fontM = /<div class="font">([\s\S]*?)<\/div>/i.exec(html);
    const infoTxt = fontM ? stripTags(fontM[1]) : "";
    const jerseyM = /（(\d+)号）/.exec(infoTxt);
    const heightM = /身高：([^体]+)/.exec(infoTxt);
    const weightM = /体重：([^生]+)/.exec(infoTxt);
    const birthM = /生日：(\d{4}-\d{2}-\d{2})/.exec(infoTxt);
    const schoolM = /学校：([^选国]+)/.exec(infoTxt);
    const draftM = /选秀：([^国]+)/.exec(infoTxt);
    const age = birthM ? Math.max(18, (/* @__PURE__ */ new Date()).getUTCFullYear() - Number(birthM[1].slice(0, 4))) : null;
    return {
      headshotUrl,
      jersey: jerseyM ? jerseyM[1] : void 0,
      bio: {
        height: heightM ? heightM[1].trim() : null,
        weight: weightM ? weightM[1].trim() : null,
        birth_date: birthM ? birthM[1] : null,
        age,
        college: schoolM ? schoolM[1].trim() : null,
        draft: draftM ? { display: draftM[1].trim() } : null
      }
    };
  }
  async fetchPlayers() {
    return Array.from(this.discoveredPlayers.values());
  }
};

// sync/src/providers/espn.ts
var BASE2 = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
var HEADERS3 = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };
var ABBR_MAP = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS"
};
var normAbbr = (a) => {
  const u = String(a || "").toUpperCase();
  return ABBR_MAP[u] || u;
};
function dateRange2(from, to) {
  const out = [];
  const d = /* @__PURE__ */ new Date(`${from}T00:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 15) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
var toInt = (v) => {
  if (v == null || v === "" || v === "--") return 0;
  const n = parseInt(String(v).replace("+", ""), 10);
  return Number.isFinite(n) ? n : 0;
};
var parsePair2 = (v) => {
  const parts = String(v || "").split("-");
  return [toInt(parts[0]), toInt(parts[1])];
};
async function fetchJson(url2) {
  const res = await fetch(url2, { headers: HEADERS3, signal: AbortSignal.timeout(15e3) });
  if (!res.ok) throw new Error(`ESPN ${url2} -> HTTP ${res.status}`);
  return res.json();
}
var EspnProvider = class {
  name = "espn";
  discoveredPlayers = /* @__PURE__ */ new Map();
  async fetchTeams() {
    const data = await fetchJson(`${BASE2}/teams`);
    const list = data?.sports?.[0]?.leagues?.[0]?.teams || [];
    return list.map(({ team: t }) => ({
      externalId: String(t.id),
      abbr: normAbbr(t.abbreviation)
    }));
  }
  async fetchPlayers() {
    return Array.from(this.discoveredPlayers.values());
  }
  async fetchRosterForTeams(espnTeamIds) {
    const out = [];
    for (const tid of espnTeamIds) {
      const data = await fetchJson(`${BASE2}/teams/${tid}/roster`);
      const teamAbbr = normAbbr(data?.team?.abbreviation);
      for (const a of data?.athletes || []) {
        const extId = String(a.id);
        const p = {
          externalId: extId,
          teamAbbr,
          name: String(a.fullName || a.displayName || "").trim(),
          firstName: a.firstName || void 0,
          lastName: a.lastName || void 0,
          shortName: a.shortName || void 0,
          position: a.position?.abbreviation || void 0,
          jersey: a.jersey ? String(a.jersey) : void 0,
          headshotUrl: a.headshot?.href || void 0,
          salary: a.contract?.salary ? Number(a.contract.salary) : void 0,
          isActive: true
        };
        this.discoveredPlayers.set(extId, p);
        out.push(p);
      }
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const out = [];
    for (const d of dateRange2(fromDate, toDate)) {
      const ymd = d.replace(/-/g, "");
      const data = await fetchJson(`${BASE2}/scoreboard?dates=${ymd}&limit=100`);
      for (const ev of data?.events || []) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;
        const h = comp.competitors?.find((c) => c.homeAway === "home");
        const a = comp.competitors?.find((c) => c.homeAway === "away");
        if (!h || !a) continue;
        const rawState = ev.status?.type?.state;
        const state = rawState === "post" ? "final" : rawState === "in" ? "in" : "pre";
        const status = state === "final" ? "final" : state === "in" ? "live" : "scheduled";
        out.push({
          externalId: String(ev.id),
          season: Number(ev.season?.year) || 2027,
          seasonType: Number(ev.season?.type) || 2,
          gameDate: d,
          startTime: ev.date || `${d}T00:00:00Z`,
          homeAbbr: normAbbr(h.team?.abbreviation),
          awayAbbr: normAbbr(a.team?.abbreviation),
          state,
          status,
          statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.description || void 0,
          period: Number(ev.status?.period) || 0,
          clock: ev.status?.displayClock || void 0,
          homeScore: state === "pre" ? 0 : toInt(h.score),
          awayScore: state === "pre" ? 0 : toInt(a.score),
          homeRecord: h.records?.[0]?.summary || void 0,
          awayRecord: a.records?.[0]?.summary || void 0,
          meta: { espn_event_id: String(ev.id) }
        });
      }
    }
    return out;
  }
  async fetchGameDetail(gameExternalId) {
    const data = await fetchJson(`${BASE2}/summary?event=${gameExternalId}`);
    const comp = data?.header?.competitions?.[0];
    const rawState = comp?.status?.type?.state;
    const state = rawState === "post" ? "final" : rawState === "in" ? "in" : rawState === "pre" ? "pre" : void 0;
    const h = comp?.competitors?.find((c) => c.homeAway === "home");
    const a = comp?.competitors?.find((c) => c.homeAway === "away");
    const box = [];
    for (const tb of data?.boxscore?.players || []) {
      const teamAbbr = normAbbr(tb.team?.abbreviation);
      const statsBlock = tb.statistics?.[0];
      const keys = statsBlock?.keys || [];
      for (const ath of statsBlock?.athletes || []) {
        const p = ath.athlete;
        if (!p?.id) continue;
        const extId = String(p.id);
        this.discoveredPlayers.set(extId, {
          externalId: extId,
          teamAbbr,
          name: String(p.displayName || "").trim(),
          shortName: p.shortName || void 0,
          position: p.position?.abbreviation || void 0,
          jersey: p.jersey ? String(p.jersey) : void 0,
          headshotUrl: p.headshot?.href || void 0,
          isActive: true
        });
        const vals = Object.fromEntries(keys.map((k, i) => [k, ath.stats?.[i]]));
        const [fgm, fga] = parsePair2(vals["fieldGoalsMade-fieldGoalsAttempted"]);
        const [fg3m, fg3a] = parsePair2(vals["threePointFieldGoalsMade-threePointFieldGoalsAttempted"]);
        const [ftm, fta] = parsePair2(vals["freeThrowsMade-freeThrowsAttempted"]);
        box.push({
          gameExternalId,
          playerExternalId: extId,
          teamAbbr,
          starter: !!ath.starter,
          dnp: !!ath.didNotPlay,
          dnpReason: ath.didNotPlay ? ath.reason || void 0 : void 0,
          minutes: ath.didNotPlay ? 0 : toInt(vals.minutes),
          pts: ath.didNotPlay ? 0 : toInt(vals.points),
          reb: ath.didNotPlay ? 0 : toInt(vals.rebounds),
          oreb: ath.didNotPlay ? 0 : toInt(vals.offensiveRebounds),
          dreb: ath.didNotPlay ? 0 : toInt(vals.defensiveRebounds),
          ast: ath.didNotPlay ? 0 : toInt(vals.assists),
          stl: ath.didNotPlay ? 0 : toInt(vals.steals),
          blk: ath.didNotPlay ? 0 : toInt(vals.blocks),
          tov: ath.didNotPlay ? 0 : toInt(vals.turnovers),
          pf: ath.didNotPlay ? 0 : toInt(vals.fouls),
          fgm: ath.didNotPlay ? 0 : fgm,
          fga: ath.didNotPlay ? 0 : fga,
          fg3m: ath.didNotPlay ? 0 : fg3m,
          fg3a: ath.didNotPlay ? 0 : fg3a,
          ftm: ath.didNotPlay ? 0 : ftm,
          fta: ath.didNotPlay ? 0 : fta,
          plusMinus: ath.didNotPlay ? 0 : toInt(vals.plusMinus)
        });
      }
    }
    return {
      game: comp ? {
        state,
        status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
        statusDetail: comp.status?.type?.shortDetail || void 0,
        period: Number(comp.status?.period) || 0,
        clock: comp.status?.displayClock || void 0,
        homeScore: state === "pre" ? 0 : toInt(h?.score),
        awayScore: state === "pre" ? 0 : toInt(a?.score),
        linescores: {
          home: (h?.linescores || []).map((x) => toInt(x.displayValue)),
          away: (a?.linescores || []).map((x) => toInt(x.displayValue))
        }
      } : void 0,
      box
    };
  }
};

// sync/src/aggregator.ts
async function recomputeSeasonStats(season, seasonType = 2) {
  await pool2.query(
    `
    WITH base AS (
      SELECT
        s.player_id,
        g.season,
        g.season_type,
        (array_agg(s.team_id ORDER BY g.start_time DESC))[1] AS team_id,
        count(*)::int AS gp,
        count(*) FILTER (WHERE s.starter)::int AS gs,
        round(avg(s.minutes), 1) AS min,
        round(avg(s.pts), 1) AS pts,
        round(avg(s.reb), 1) AS reb,
        round(avg(s.oreb), 1) AS oreb,
        round(avg(s.dreb), 1) AS dreb,
        round(avg(s.ast), 1) AS ast,
        round(avg(s.stl), 1) AS stl,
        round(avg(s.blk), 1) AS blk,
        round(avg(s.tov), 1) AS tov,
        round(avg(s.pf), 1) AS pf,
        round(avg(s.fgm), 1) AS fgm,
        round(avg(s.fga), 1) AS fga,
        round(100.0 * sum(s.fgm) / nullif(sum(s.fga), 0), 1) AS fg_pct,
        round(avg(s.fg3m), 1) AS fg3m,
        round(avg(s.fg3a), 1) AS fg3a,
        round(100.0 * sum(s.fg3m) / nullif(sum(s.fg3a), 0), 1) AS fg3_pct,
        round(avg(s.ftm), 1) AS ftm,
        round(avg(s.fta), 1) AS fta,
        round(100.0 * sum(s.ftm) / nullif(sum(s.fta), 0), 1) AS ft_pct,
        round(100.0 * sum(s.pts) / nullif(2 * (sum(s.fga) + 0.44 * sum(s.fta)), 0), 1) AS ts_pct,
        round(100.0 * (sum(s.fgm) + 0.5 * sum(s.fg3m)) / nullif(sum(s.fga), 0), 1) AS efg_pct,
        round(sum(s.ast)::numeric / nullif(sum(s.tov), 0), 2) AS ast_to,
        round(sum(s.stl)::numeric / nullif(sum(s.tov), 0), 2) AS stl_to,
        round(avg(s.plus_minus), 1) AS plus_minus,
        count(*) FILTER (WHERE (s.pts>=10)::int + (s.reb>=10)::int + (s.ast>=10)::int + (s.stl>=10)::int + (s.blk>=10)::int >= 2)::int AS dd2,
        count(*) FILTER (WHERE (s.pts>=10)::int + (s.reb>=10)::int + (s.ast>=10)::int + (s.stl>=10)::int + (s.blk>=10)::int >= 3)::int AS td3,
        sum(s.pts)::int AS pts_total,
        sum(s.reb)::int AS reb_total,
        sum(s.ast)::int AS ast_total,
        sum(s.stl)::int AS stl_total,
        sum(s.blk)::int AS blk_total,
        sum(s.fg3m)::int AS fg3m_total
      FROM public.player_game_stats s
      JOIN public.games g ON g.id = s.game_id
      WHERE g.season = $1 AND g.season_type = $2 AND NOT s.dnp AND coalesce(s.minutes, 0) > 0
      GROUP BY s.player_id, g.season, g.season_type
    ),
    ranked AS (
      SELECT b.*,
        (b.gp >= greatest(1, ceil(0.7 * max(b.gp) OVER ()))) AS qualified,
        rank() OVER (ORDER BY b.pts DESC) AS r_pts,
        rank() OVER (ORDER BY b.reb DESC) AS r_reb,
        rank() OVER (ORDER BY b.ast DESC) AS r_ast,
        rank() OVER (ORDER BY b.stl DESC) AS r_stl,
        rank() OVER (ORDER BY b.blk DESC) AS r_blk,
        rank() OVER (ORDER BY b.fg_pct DESC NULLS LAST) AS r_fg_pct,
        rank() OVER (ORDER BY b.fg3_pct DESC NULLS LAST) AS r_fg3_pct,
        rank() OVER (ORDER BY b.ft_pct DESC NULLS LAST) AS r_ft_pct,
        rank() OVER (ORDER BY b.ts_pct DESC NULLS LAST) AS r_ts_pct
      FROM base b
    )
    INSERT INTO public.player_season_stats (
      player_id, season, season_type, team_id, gp, gs, min, pts, reb, oreb, dreb,
      ast, stl, blk, tov, pf, fgm, fga, fg_pct, fg3m, fg3a, fg3_pct, ftm, fta, ft_pct,
      ts_pct, efg_pct, ast_to, stl_to, plus_minus, dd2, td3,
      pts_total, reb_total, ast_total, stl_total, blk_total, fg3m_total,
      qualified, ranks
    )
    SELECT
      player_id, season, season_type, team_id, gp, gs, min, pts, reb, oreb, dreb,
      ast, stl, blk, tov, pf, fgm, fga, fg_pct, fg3m, fg3a, fg3_pct, ftm, fta, ft_pct,
      ts_pct, efg_pct, ast_to, stl_to, plus_minus, dd2, td3,
      pts_total, reb_total, ast_total, stl_total, blk_total, fg3m_total,
      qualified,
      jsonb_build_object(
        'pts', r_pts, 'reb', r_reb, 'ast', r_ast, 'stl', r_stl, 'blk', r_blk,
        'fg_pct', r_fg_pct, 'fg3_pct', r_fg3_pct, 'ft_pct', r_ft_pct, 'ts_pct', r_ts_pct
      )
    FROM ranked
    ON CONFLICT (player_id, season, season_type) DO UPDATE SET
      team_id = EXCLUDED.team_id, gp = EXCLUDED.gp, gs = EXCLUDED.gs, min = EXCLUDED.min,
      pts = EXCLUDED.pts, reb = EXCLUDED.reb, oreb = EXCLUDED.oreb, dreb = EXCLUDED.dreb,
      ast = EXCLUDED.ast, stl = EXCLUDED.stl, blk = EXCLUDED.blk, tov = EXCLUDED.tov, pf = EXCLUDED.pf,
      fgm = EXCLUDED.fgm, fga = EXCLUDED.fga, fg_pct = EXCLUDED.fg_pct,
      fg3m = EXCLUDED.fg3m, fg3a = EXCLUDED.fg3a, fg3_pct = EXCLUDED.fg3_pct,
      ftm = EXCLUDED.ftm, fta = EXCLUDED.fta, ft_pct = EXCLUDED.ft_pct,
      ts_pct = EXCLUDED.ts_pct, efg_pct = EXCLUDED.efg_pct,
      ast_to = EXCLUDED.ast_to, stl_to = EXCLUDED.stl_to, plus_minus = EXCLUDED.plus_minus,
      dd2 = EXCLUDED.dd2, td3 = EXCLUDED.td3,
      pts_total = EXCLUDED.pts_total, reb_total = EXCLUDED.reb_total, ast_total = EXCLUDED.ast_total,
      stl_total = EXCLUDED.stl_total, blk_total = EXCLUDED.blk_total, fg3m_total = EXCLUDED.fg3m_total,
      qualified = EXCLUDED.qualified, ranks = EXCLUDED.ranks
    `,
    [season, seasonType]
  );
  await pool2.query(
    `
    WITH tg AS (
      SELECT
        s.team_id,
        g.season,
        g.season_type,
        g.id AS game_id,
        sum(s.pts) AS pts, sum(s.reb) AS reb, sum(s.oreb) AS oreb,
        sum(s.ast) AS ast, sum(s.stl) AS stl, sum(s.blk) AS blk, sum(s.tov) AS tov,
        sum(s.fgm) AS fgm, sum(s.fga) AS fga, sum(s.fg3m) AS fg3m, sum(s.fg3a) AS fg3a,
        sum(s.ftm) AS ftm, sum(s.fta) AS fta,
        CASE WHEN g.home_team_id = s.team_id THEN g.away_score ELSE g.home_score END AS opp_pts
      FROM public.player_game_stats s
      JOIN public.games g ON g.id = s.game_id
      WHERE g.season = $1 AND g.season_type = $2 AND g.state IN ('in','final')
      GROUP BY s.team_id, g.season, g.season_type, g.id, g.home_team_id, g.home_score, g.away_score
    ),
    agg AS (
      SELECT
        team_id, season, season_type,
        count(*)::int AS gp,
        round(avg(pts), 1) AS pts, round(avg(reb), 1) AS reb, round(avg(ast), 1) AS ast,
        round(avg(stl), 1) AS stl, round(avg(blk), 1) AS blk, round(avg(tov), 1) AS tov,
        round(100.0 * sum(fgm) / nullif(sum(fga), 0), 1) AS fg_pct,
        round(100.0 * sum(fg3m) / nullif(sum(fg3a), 0), 1) AS fg3_pct,
        round(100.0 * sum(ftm) / nullif(sum(fta), 0), 1) AS ft_pct,
        round(avg(oreb), 1) AS oreb,
        round(avg(opp_pts), 1) AS opp_pts
      FROM tg
      GROUP BY team_id, season, season_type
    ),
    ranked AS (
      SELECT a.*,
        rank() OVER (ORDER BY pts DESC) AS r_pts,
        rank() OVER (ORDER BY reb DESC) AS r_reb,
        rank() OVER (ORDER BY ast DESC) AS r_ast,
        rank() OVER (ORDER BY opp_pts ASC) AS r_opp_pts
      FROM agg a
    )
    INSERT INTO public.team_season_stats (
      team_id, season, season_type, gp, pts, reb, ast, stl, blk, tov,
      fg_pct, fg3_pct, ft_pct, oreb, opp_pts, ranks
    )
    SELECT
      team_id, season, season_type, gp, pts, reb, ast, stl, blk, tov,
      fg_pct, fg3_pct, ft_pct, oreb, opp_pts,
      jsonb_build_object(
        'pts', jsonb_build_object('value', pts, 'rank', r_pts),
        'reb', jsonb_build_object('value', reb, 'rank', r_reb),
        'ast', jsonb_build_object('value', ast, 'rank', r_ast),
        'opp_pts', jsonb_build_object('value', opp_pts, 'rank', r_opp_pts)
      )
    FROM ranked
    ON CONFLICT (team_id, season, season_type) DO UPDATE SET
      gp = EXCLUDED.gp, pts = EXCLUDED.pts, reb = EXCLUDED.reb, ast = EXCLUDED.ast,
      stl = EXCLUDED.stl, blk = EXCLUDED.blk, tov = EXCLUDED.tov,
      fg_pct = EXCLUDED.fg_pct, fg3_pct = EXCLUDED.fg3_pct, ft_pct = EXCLUDED.ft_pct,
      oreb = EXCLUDED.oreb, opp_pts = EXCLUDED.opp_pts, ranks = EXCLUDED.ranks
    `,
    [season, seasonType]
  );
}

// api/settlement.ts
var LINEUP_SLOT_KEYS = ["C", "F1", "F2", "G1", "G2"];
var DEFAULT_FANTASY_WEIGHTS = {
  min: 0,
  pts: 1,
  reb: 1.2,
  oreb: 0,
  dreb: 0,
  ast: 1.5,
  stl: 3,
  blk: 3,
  tov: -1,
  pf: 0,
  fgm: 0,
  fga: 0,
  fg3m: 0,
  fg3a: 0,
  ftm: 0,
  fta: 0,
  plus_minus: 0
};
function normalizeFantasyRules(input) {
  const weights = { ...DEFAULT_FANTASY_WEIGHTS };
  if (input && Array.isArray(input.stats)) {
    for (const s of input.stats) {
      if (s?.key && typeof s.weight === "number" && Number.isFinite(s.weight) && s.key in weights) {
        weights[s.key] = s.weight;
      }
    }
  }
  const doubleDouble = typeof input?.doubleDouble === "number" && Number.isFinite(input.doubleDouble) ? input.doubleDouble : 1.5;
  const tripleDouble = typeof input?.tripleDouble === "number" && Number.isFinite(input.tripleDouble) ? input.tripleDouble : 3;
  return { weights, doubleDouble, tripleDouble, raw: input && Array.isArray(input.stats) ? input : null };
}
function calcPlayerFantasy(box, ruleInput) {
  const norm = normalizeFantasyRules(ruleInput);
  if (!box || box.dnp === true) {
    return {
      total: 0,
      bonusPoints: 0,
      bonusKey: void 0,
      breakdown: { pts: 0, reb: 0, ast: 0, def: 0, fg3m: 0, tov: 0 },
      dnp: !!box?.dnp
    };
  }
  const ptsOf = (k) => (Number(box[k]) || 0) * (norm.weights[k] || 0);
  let sum = 0;
  for (const k of Object.keys(norm.weights)) sum += ptsOf(k);
  const pos10 = ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(box[k]) || 0) >= 10).length;
  const bonusKey = pos10 >= 3 ? "tripleDouble" : pos10 >= 2 ? "doubleDouble" : void 0;
  const bonusPoints = bonusKey === "tripleDouble" ? norm.tripleDouble : bonusKey === "doubleDouble" ? norm.doubleDouble : 0;
  const round1 = (n) => Math.round(n * 10) / 10;
  return {
    total: round1(sum + bonusPoints),
    bonusPoints: round1(bonusPoints),
    bonusKey,
    breakdown: {
      pts: round1(ptsOf("pts")),
      reb: round1(ptsOf("reb")),
      ast: round1(ptsOf("ast")),
      def: round1(ptsOf("stl") + ptsOf("blk")),
      fg3m: round1(ptsOf("fg3m")),
      tov: round1(ptsOf("tov"))
    },
    dnp: false
  };
}
function extractSlotIds(rawSlots) {
  const out = {};
  if (!rawSlots || typeof rawSlots !== "object") return out;
  for (const k of LINEUP_SLOT_KEYS) {
    const v = rawSlots[k];
    const pid = typeof v === "object" && v !== null ? Number(v.player_id ?? v.id) : Number(v);
    if (Number.isInteger(pid) && pid > 0) out[k] = pid;
  }
  return out;
}
function assignCompetitionRanks(sortedDesc) {
  let prevScore = null;
  let prevRank = 0;
  return sortedDesc.map((item, idx) => {
    const rank = prevScore !== null && item.score === prevScore ? prevRank : idx + 1;
    prevScore = item.score;
    prevRank = rank;
    return { ...item, rank };
  });
}
function classifyGameReadiness(row) {
  if (!row.game_id) return "none";
  const st = row.game_state || "pre";
  if (st === "in") return "live";
  if (st === "pre") return "pending";
  if (st === "final") {
    const cnt = Number(row.game_stats_count || 0);
    if (cnt <= 0 || row.game_box_status === "missing") return "missing_stats";
    return "final_ready";
  }
  return "pending";
}
function computeSettlementStatus(gameStates, date, todayEt) {
  const relevant = gameStates.filter((s) => s !== "none");
  if (relevant.length === 0) {
    return date < todayEt ? "final" : "pending";
  }
  if (relevant.some((s) => s === "live")) return "live";
  if (relevant.some((s) => s === "missing_stats")) return "missing_stats";
  const hasFinal = relevant.some((s) => s === "final_ready");
  const hasPending = relevant.some((s) => s === "pending");
  if (hasFinal && hasPending) return "live";
  if (hasPending) return "pending";
  return "final";
}
async function settleLineups(queryFn, opts) {
  const todayEt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(/* @__PURE__ */ new Date());
  const scopes = [];
  if (opts.groupId !== void 0 && opts.groupId !== null) {
    const [g] = await queryFn(`SELECT id, name, rules FROM public.groups WHERE id = $1`, [opts.groupId]);
    if (g) scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
  } else if (opts.soloUserId) {
    scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: opts.soloUserId });
  } else {
    const roomRows = await queryFn(
      `SELECT DISTINCT g.id, g.name, g.rules
       FROM public.lineups l
       JOIN public.groups g ON g.id = l.group_id
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NOT NULL`,
      [opts.date]
    );
    for (const g of roomRows) {
      scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
    }
    const soloRows = await queryFn(
      `SELECT DISTINCT l.user_id
       FROM public.lineups l
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NULL`,
      [opts.date]
    );
    for (const u of soloRows) {
      scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: String(u.user_id) });
    }
  }
  let settledCount = 0;
  for (const sc of scopes) {
    const lineups = sc.groupId !== null ? await queryFn(
      `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true`,
      [opts.date, sc.groupId]
    ) : await queryFn(
      `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id IS NULL AND l.user_id = $2::uuid AND l.locked = true`,
      [opts.date, sc.soloUserId]
    );
    if (!lineups.length) continue;
    const allPids = /* @__PURE__ */ new Set();
    const parsed = lineups.map((l) => {
      const slotIds = extractSlotIds(l.slots);
      Object.values(slotIds).forEach((pid) => pid && allPids.add(pid));
      return { ...l, id: Number(l.id), slotIds };
    });
    const pidArr = Array.from(allPids);
    const statRows = pidArr.length ? await queryFn(
      `SELECT p.id AS player_id, p.name, p.name_zh, p.position, t.abbr AS team_abbr,
             g.id AS game_id, g.state AS game_state, g.meta->>'box_status' AS game_box_status,
             (SELECT count(*)::int FROM public.player_game_stats x WHERE x.game_id = g.id) AS game_stats_count,
             s.dnp, s.minutes, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
             s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
           FROM public.players p
           LEFT JOIN public.teams t ON t.id = p.team_id
           LEFT JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
           LEFT JOIN public.player_game_stats s ON s.game_id = g.id AND s.player_id = p.id
           WHERE p.id = ANY($1::bigint[])
           ORDER BY (CASE g.state WHEN 'in' THEN 1 WHEN 'final' THEN 2 WHEN 'pre' THEN 3 ELSE 4 END) ASC, s.pts IS NOT NULL DESC, g.id ASC`,
      [pidArr, opts.date]
    ) : [];
    const rowByPid = /* @__PURE__ */ new Map();
    const gameReadinessByGameId = /* @__PURE__ */ new Map();
    for (const r of statRows) {
      const pid = Number(r.player_id);
      if (rowByPid.has(pid)) continue;
      rowByPid.set(pid, r);
      if (r.game_id) {
        gameReadinessByGameId.set(Number(r.game_id), classifyGameReadiness(r));
      }
    }
    const scopeStatus = computeSettlementStatus(Array.from(gameReadinessByGameId.values()), opts.date, todayEt);
    const scored = parsed.map((l) => {
      let total = 0;
      const snapshot = {};
      for (const k of LINEUP_SLOT_KEYS) {
        const pid = l.slotIds[k];
        if (!pid) continue;
        const r = rowByPid.get(pid);
        const box = r && (r.pts !== null || r.minutes !== null || r.dnp === true) ? {
          dnp: !!r.dnp,
          min: Number(r.minutes) || 0,
          pts: Number(r.pts) || 0,
          reb: Number(r.reb) || 0,
          oreb: Number(r.oreb) || 0,
          dreb: Number(r.dreb) || 0,
          ast: Number(r.ast) || 0,
          stl: Number(r.stl) || 0,
          blk: Number(r.blk) || 0,
          tov: Number(r.tov) || 0,
          pf: Number(r.pf) || 0,
          fgm: Number(r.fgm) || 0,
          fga: Number(r.fga) || 0,
          fg3m: Number(r.fg3m) || 0,
          fg3a: Number(r.fg3a) || 0,
          ftm: Number(r.ftm) || 0,
          fta: Number(r.fta) || 0,
          plus_minus: Number(r.plus_minus) || 0
        } : { dnp: false, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
        const calc = calcPlayerFantasy(box, sc.rules);
        total += calc.total;
        snapshot[k] = {
          player_id: pid,
          name: r?.name || "",
          name_zh: r?.name_zh || null,
          team_abbr: r?.team_abbr || null,
          pts: box.pts,
          reb: box.reb,
          ast: box.ast,
          dnp: !!box.dnp,
          score: calc.total
        };
      }
      return { ...l, score: Math.round(total * 10) / 10, snapshot };
    }).sort((a, b) => b.score - a.score);
    const ranked = assignCompetitionRanks(scored);
    const isFinal = scopeStatus === "final";
    for (const item of ranked) {
      await queryFn(
        `INSERT INTO public.lineup_results
           (lineup_id, user_id, game_date, group_id, group_name, status, score, rank, total_entries, slots_snapshot, settled_at)
         VALUES ($1, $2::uuid, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, CASE WHEN $6 = 'final' THEN now() ELSE NULL END)
         ON CONFLICT (lineup_id) DO UPDATE SET
           group_name = EXCLUDED.group_name,
           status = EXCLUDED.status,
           score = EXCLUDED.score,
           rank = EXCLUDED.rank,
           total_entries = EXCLUDED.total_entries,
           slots_snapshot = EXCLUDED.slots_snapshot,
           settled_at = CASE
             WHEN EXCLUDED.status = 'final' THEN COALESCE(public.lineup_results.settled_at, now())
             ELSE NULL
           END`,
        [
          item.id,
          item.user_id,
          opts.date,
          sc.groupId,
          sc.groupName,
          scopeStatus,
          item.score,
          isFinal ? item.rank : null,
          ranked.length,
          JSON.stringify(item.snapshot)
        ]
      );
      if (isFinal) settledCount++;
    }
  }
  return { scopes: scopes.length, settled: settledCount };
}

// sync/src/sync.ts
function makeProvider(name) {
  if (name === "hupu") return new HupuProvider();
  if (name === "espn") return new EspnProvider();
  if (name === "balldontlie") return new BallDontLieProvider();
  if (name === "nba-cdn") return new NbaCdnProvider();
  return new SeedProvider();
}
async function withRetry(fn, maxAttempts = 3, baseDelayMs = 600) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
      }
    }
  }
  throw lastErr;
}
var idCache = /* @__PURE__ */ new Map();
var nextIdCache = /* @__PURE__ */ new Map();
var cacheLoaded = false;
async function preloadIdCache() {
  if (cacheLoaded) return;
  const rows = await query(
    `SELECT entity_type, source, external_id, internal_id FROM public.external_id_map`
  );
  for (const r of rows) idCache.set(`${r.entity_type}:${r.source}:${r.external_id}`, Number(r.internal_id));
  for (const [et, tbl] of [["team", "teams"], ["player", "players"], ["game", "games"]]) {
    const [m] = await query(
      `SELECT greatest(coalesce((SELECT max(id) FROM public.${tbl}), 0), coalesce((SELECT max(internal_id) FROM public.external_id_map WHERE entity_type=$1), 0)) AS m`,
      [et]
    );
    nextIdCache.set(et, Number(m.m) + 1);
  }
  cacheLoaded = true;
}
async function resolveOrCreateId(entityType, source, externalId, preferredId) {
  await preloadIdCache();
  const key = `${entityType}:${source}:${externalId}`;
  const cached = idCache.get(key);
  if (cached !== void 0) return cached;
  let internalId = preferredId;
  if (!internalId) {
    internalId = nextIdCache.get(entityType) || 1;
    nextIdCache.set(entityType, internalId + 1);
  }
  idCache.set(key, internalId);
  await upsert("external_id_map", ["entity_type", "source", "external_id"], {
    entity_type: entityType,
    internal_id: internalId,
    source,
    external_id: externalId
  });
  return internalId;
}
function etDateOffset(days) {
  const d = new Date(Date.now() + days * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
}
async function run(argv = process.argv.slice(2)) {
  const providerName = (argv.find((a) => a.startsWith("--provider="))?.split("=")[1] || process.env.SYNC_PROVIDER || "hupu").toLowerCase();
  const season = Number(argv.find((a) => a.startsWith("--season="))?.split("=")[1] || 2027);
  const daysBackArg = argv.find((a) => a.startsWith("--days-back="))?.split("=")[1];
  const aheadArg = argv.find((a) => a.startsWith("--ahead="))?.split("=")[1];
  const gamesOnly = argv.includes("--games-only");
  const fromDate = argv.find((a) => a.startsWith("--from="))?.split("=")[1] || etDateOffset(-(Number(daysBackArg) || 0));
  const toDate = argv.find((a) => a.startsWith("--to="))?.split("=")[1] || etDateOffset(Number(aheadArg) || 0);
  const provider = makeProvider(providerName);
  const scope = `${fromDate}..${toDate}`;
  const [{ id: runId }] = await query(
    `INSERT INTO public.sync_runs (source, job_type, scope) VALUES ($1, $2, $3) RETURNING id`,
    [provider.name, gamesOnly ? "games" : "sync", scope]
  );
  let items = 0;
  try {
    if (!gamesOnly) {
      const pTeams = await provider.fetchTeams();
      const pTeamByAbbr = new Map(pTeams.map((t) => [findTeamByAbbr(t.abbr)?.abbr || t.abbr, t]));
      const LOGO_ABBR = { GSW: "GS", NOP: "NO", NYK: "NY", SAS: "SA", UTA: "UTAH", WAS: "WSH" };
      for (const tm of NBA_TEAMS) {
        const ext = pTeamByAbbr.get(tm.abbr);
        const logoFile = LOGO_ABBR[tm.abbr] || tm.abbr;
        await upsert("teams", ["id"], {
          id: tm.id,
          abbr: tm.abbr,
          name: tm.name,
          name_zh: tm.name_zh,
          short_name: tm.short_name,
          short_name_zh: tm.short_name_zh,
          location: tm.location,
          conference: tm.conference,
          division: tm.division,
          division_zh: tm.division_zh,
          color: tm.color,
          alt_color: tm.alt_color,
          logo_url: `/img/teams/${logoFile}.png`,
          venue: ext?.venue ?? null,
          coaches: ext?.coaches ?? [],
          standing: ext?.standing ?? null,
          record_splits: ext?.recordSplits ?? null
        });
        if (ext?.externalId) await resolveOrCreateId("team", provider.name, ext.externalId, tm.id);
        items++;
      }
      const pPlayers = await provider.fetchPlayers();
      for (const pl of pPlayers) {
        const team = pl.teamAbbr ? findTeamByAbbr(pl.teamAbbr) : void 0;
        const internalId = await resolveOrCreateId("player", provider.name, pl.externalId);
        const inj = pl.injury ? { ...pl.injury, status_zh: INJURY_STATUS_ZH[pl.injuryStatus || ""] || pl.injuryStatus } : null;
        await upsert("players", ["id"], {
          id: internalId,
          name: pl.name,
          name_zh: pl.nameZh ?? null,
          first_name: pl.firstName ?? null,
          last_name: pl.lastName ?? null,
          short_name: pl.shortName ?? null,
          team_id: team?.id ?? null,
          position: pl.position ?? null,
          position_zh: pl.position ? POSITION_ZH[pl.position] ?? null : null,
          pos_group: posGroup(pl.position),
          jersey: pl.jersey ?? null,
          headshot_url: pl.headshotUrl ?? null,
          salary: pl.salary ?? null,
          is_active: pl.isActive,
          injury_status: pl.injuryStatus ?? null,
          injury_status_zh: pl.injuryStatus ? INJURY_STATUS_ZH[pl.injuryStatus] || pl.injuryStatus : null,
          injury: inj,
          bio: pl.bio ?? {},
          contracts: pl.contracts ?? []
        });
        items++;
      }
    }
    const forceDetail = argv.includes("--force");
    const withPlays = argv.includes("--with-plays");
    const existingFinal = /* @__PURE__ */ new Set();
    if (!forceDetail) {
      const finRows = await query(
        `SELECT g.id FROM public.games g WHERE g.game_date >= $1::date AND g.game_date <= $2::date AND g.state = 'final'
         AND COALESCE(g.meta->>'box_status', '') <> 'missing'
         AND EXISTS (SELECT 1 FROM public.player_game_stats s WHERE s.game_id = g.id)`,
        [fromDate, toDate]
      );
      for (const r of finRows) existingFinal.add(Number(r.id));
    }
    const chunks = [];
    let cur = /* @__PURE__ */ new Date(`${fromDate}T00:00:00Z`);
    const endD = /* @__PURE__ */ new Date(`${toDate}T00:00:00Z`);
    while (cur <= endD) {
      const cFrom = cur.toISOString().slice(0, 10);
      const cEnd = new Date(Math.min(endD.getTime(), cur.getTime() + 9 * 864e5));
      chunks.push([cFrom, cEnd.toISOString().slice(0, 10)]);
      cur = new Date(cEnd.getTime() + 864e5);
    }
    const gameErrors = [];
    const touchedDates = /* @__PURE__ */ new Set();
    for (const [cFrom, cTo] of chunks) {
      let pGames = [];
      try {
        pGames = await withRetry(() => provider.fetchGames(cFrom, cTo), 2, 800);
      } catch (e) {
        const msg = `chunk ${cFrom}..${cTo}: ${String(e?.message || e)}`;
        console.warn(`[sync] ${msg}`);
        gameErrors.push(msg);
        continue;
      }
      for (const g of pGames) {
        const home = findTeamByAbbr(g.homeAbbr);
        const away = findTeamByAbbr(g.awayAbbr);
        if (!home || !away) continue;
        const gameId = await resolveOrCreateId("game", provider.name, g.externalId);
        touchedDates.add(g.gameDate);
        if (g.state === "final" && existingFinal.has(gameId)) {
          continue;
        }
        let detail = { box: [] };
        let detailFailed = false;
        if (g.state !== "pre") {
          try {
            detail = await withRetry(() => provider.fetchGameDetail(g.externalId), 2, 700);
          } catch (e) {
            detailFailed = true;
            const msg = `game ${g.externalId} (${g.awayAbbr}@${g.homeAbbr}): ${String(e?.message || e)}`;
            console.warn(`[sync] per-game fetch failed, continuing batch -> ${msg}`);
            gameErrors.push(msg);
          }
        }
        const merged = { ...g, ...detail.game || {} };
        const boxStatus = merged.state === "pre" ? "scheduled" : merged.state === "in" ? detailFailed ? "live_partial" : "live" : detailFailed || detail.box.length === 0 ? "missing" : "final_ready";
        await upsert("games", ["id"], {
          id: gameId,
          season: merged.season,
          season_type: merged.seasonType,
          game_date: merged.gameDate,
          start_time: merged.startTime,
          home_team_id: home.id,
          away_team_id: away.id,
          state: merged.state,
          status: merged.status,
          status_zh: merged.state === "final" ? "\u5DF2\u7ED3\u675F" : merged.state === "in" ? "\u8FDB\u884C\u4E2D" : "\u672A\u5F00\u59CB",
          status_detail: merged.statusDetail ?? null,
          period: merged.period ?? 0,
          clock: merged.clock ?? null,
          home_score: merged.homeScore ?? 0,
          away_score: merged.awayScore ?? 0,
          home_record: merged.homeRecord ?? null,
          away_record: merged.awayRecord ?? null,
          linescores: merged.linescores ?? {},
          leaders: merged.leaders ?? {},
          team_stats: merged.teamStats ?? [],
          plays: withPlays ? merged.plays ?? [] : [],
          win_probability: merged.winProbability ?? [],
          meta: { ...merged.meta ?? {}, box_status: boxStatus }
        });
        items++;
        if (detail.box.length > 0) {
          const discovered = await provider.fetchPlayers();
          const byExt = new Map(discovered.map((p) => [p.externalId, p]));
          for (const s of detail.box) {
            const tm = findTeamByAbbr(s.teamAbbr);
            const pid = await resolveOrCreateId("player", provider.name, s.playerExternalId);
            const dPl = byExt.get(s.playerExternalId);
            if (dPl) {
              await upsert("players", ["id"], {
                id: pid,
                name: dPl.name,
                name_zh: dPl.nameZh ?? null,
                short_name: dPl.shortName ?? null,
                team_id: tm?.id ?? null,
                position: dPl.position ?? null,
                position_zh: dPl.position ? POSITION_ZH[dPl.position] ?? null : null,
                pos_group: posGroup(dPl.position),
                is_active: true,
                bio: dPl.bio ?? {}
              });
            }
            if (!tm) continue;
            await upsert("player_game_stats", ["game_id", "player_id"], {
              game_id: gameId,
              player_id: pid,
              team_id: tm.id,
              starter: s.starter,
              dnp: s.dnp,
              dnp_reason: s.dnpReason ?? null,
              minutes: s.minutes,
              pts: s.pts,
              reb: s.reb,
              oreb: s.oreb,
              dreb: s.dreb,
              ast: s.ast,
              stl: s.stl,
              blk: s.blk,
              tov: s.tov,
              pf: s.pf,
              fgm: s.fgm,
              fga: s.fga,
              fg3m: s.fg3m,
              fg3a: s.fg3a,
              ftm: s.ftm,
              fta: s.fta,
              plus_minus: s.plusMinus
            });
            items++;
          }
        }
      }
    }
    if (!gamesOnly && provider instanceof HupuProvider) {
      const enrichLimit = Number(argv.find((a) => a.startsWith("--enrich="))?.split("=")[1] || 20);
      if (enrichLimit > 0) {
        const missing = await query(
          `SELECT id, bio FROM public.players WHERE (headshot_url IS NULL OR headshot_url LIKE 'https://gdc.hupucdn.com%') AND bio->>'hupu_slug' IS NOT NULL ORDER BY id DESC LIMIT $1`,
          [enrichLimit]
        );
        for (const row of missing) {
          try {
            const prof = await provider.fetchPlayerProfile(row.bio.hupu_slug);
            await pool2.query(
              `UPDATE public.players SET headshot_url = $2, jersey = coalesce($3, jersey), bio = bio || $4::jsonb WHERE id = $1`,
              [row.id, prof.headshotUrl ?? null, prof.jersey ?? null, JSON.stringify(prof.bio ?? {})]
            );
            items++;
          } catch (_) {
          }
        }
      }
    }
    if (!gamesOnly) {
      const [{ need_sal, need_name }] = await query(`
        SELECT
          count(*) FILTER (WHERE salary IS NULL)::int AS need_sal,
          count(*) FILTER (WHERE name NOT LIKE '% %')::int AS need_name
        FROM public.players
      `);
      if (argv.includes("--salaries") || need_sal > 50 || need_name > 50) {
        for (let tid = 1; tid <= 30; tid++) {
          try {
            const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${tid}/roster`);
            if (!r.ok) continue;
            const data = await r.json();
            const teamAbbr = data.team?.abbreviation;
            for (const a of data.athletes || []) {
              const name = String(a.fullName || "").trim();
              if (!name) continue;
              const sal = a.contract?.salary ? Number(a.contract.salary) : null;
              const contracts = sal ? JSON.stringify([{ season, salary: sal, team_abbr: teamAbbr || null }]) : null;
              const firstName = a.firstName ? String(a.firstName).trim() : null;
              const lastName = a.lastName ? String(a.lastName).trim() : null;
              const stripped = name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim();
              await pool2.query(
                `UPDATE public.players
                 SET name = $1,
                     first_name = coalesce($5, first_name),
                     last_name = coalesce($6, last_name),
                     salary = coalesce($2, salary),
                     contracts = coalesce($3::jsonb, contracts),
                     jersey = coalesce(jersey, $4)
                 WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') IN (
                   regexp_replace(lower($1), '[^a-z0-9]', '', 'g'),
                   regexp_replace(lower($7), '[^a-z0-9]', '', 'g')
                 )`,
                [name, sal, contracts, a.jersey ? String(a.jersey) : null, firstName, lastName, stripped]
              );
            }
          } catch (_) {
          }
        }
      }
      try {
        const injRes = await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries");
        if (injRes.ok) {
          const injJson = await injRes.json();
          await pool2.query(`UPDATE public.players SET injury_status = NULL, injury_status_zh = NULL, injury = NULL WHERE injury_status IS NOT NULL`);
          for (const teamBlock of injJson.injuries || []) {
            for (const item of teamBlock.injuries || []) {
              const name = String(item.athlete?.displayName || "").trim();
              if (!name) continue;
              const status = String(item.status || "Out");
              const statusZh = INJURY_STATUS_ZH[status] || status;
              const injObj = {
                status,
                status_zh: statusZh,
                date: item.date ? String(item.date).slice(0, 10) : null,
                type: item.details?.type ?? null,
                detail: item.details?.detail ?? null,
                side: item.details?.side ?? null,
                return_date: item.details?.returnDate ?? null,
                short_comment: item.shortComment ?? null
              };
              await pool2.query(
                `UPDATE public.players SET injury_status = $2, injury_status_zh = $3, injury = $4::jsonb WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = regexp_replace(lower($1), '[^a-z0-9]', '', 'g')`,
                [name, status, statusZh, JSON.stringify(injObj)]
              );
            }
          }
        }
      } catch (_) {
      }
    }
    if (!argv.includes("--no-agg")) {
      await recomputeSeasonStats(season, 2);
    }
    for (const d of touchedDates) {
      try {
        await settleLineups(query, { date: d });
      } catch (e) {
        console.warn(`[sync] settleLineups(${d}) skipped:`, e?.message || e);
      }
    }
    if (!gamesOnly) {
      await pool2.query(`DELETE FROM public.sync_runs WHERE started_at < now() - interval '30 days'`);
    }
    const partialErr = gameErrors.length > 0 ? `partial (${gameErrors.length} err): ${gameErrors.slice(0, 3).join("; ")}` : null;
    const finalStatus = gameErrors.length > 0 && items === 0 ? "error" : "ok";
    await pool2.query(`UPDATE public.sync_runs SET status=$2, items_synced=$3, error=$4, finished_at=now() WHERE id=$1`, [runId, finalStatus, items, partialErr]);
    console.log(`[sync] provider=${provider.name} status=${finalStatus}, items=${items}, errors=${gameErrors.length}`);
    return { runId, items, scope };
  } catch (err2) {
    await pool2.query(`UPDATE public.sync_runs SET status='error', error=$2, finished_at=now() WHERE id=$1`, [runId, String(err2?.message || err2)]);
    throw err2;
  }
}
if ("file://cloudbase" === `file://${process.argv[1]}`) {
  run().finally(() => pool2.end());
}

// api/handlers.ts
var etToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(/* @__PURE__ */ new Date());
var isDate = (s) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
var isId = (s) => !!s && /^\d{1,12}$/.test(s);
var CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "*" };
var json = (status, data, cache) => ({
  status,
  body: JSON.stringify(data),
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, ...CORS }
});
var err = (status, code, message) => json(status, { error: { code, message } }, "no-store");
var SHORT = "public, max-age=15, s-maxage=30, stale-while-revalidate=120";
var MID = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";
var LONG = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
var seasonLabel = (s) => `${s - 1}-${String(s).slice(2)}`;
var TEAM_BRIEF = (a) => `json_build_object('id',${a}.id,'abbr',${a}.abbr,'name',${a}.name,'name_zh',${a}.name_zh,'short_name',${a}.short_name,'short_name_zh',${a}.short_name_zh,'logo_url',${a}.logo_url,'color',${a}.color)`;
var TEAM_FULL = `t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.location, t.color, t.alt_color, t.logo_url,
  t.conference, CASE t.conference WHEN 'East' THEN '\u4E1C\u90E8' ELSE '\u897F\u90E8' END AS conference_zh, t.division, t.division_zh,
  t.standing, t.standing->>'summary' AS standing_summary`;
var POSITIONS_ZH = {
  PG: "\u63A7\u7403\u540E\u536B",
  SG: "\u5F97\u5206\u540E\u536B",
  SF: "\u5C0F\u524D\u950B",
  PF: "\u5927\u524D\u950B",
  C: "\u4E2D\u950B",
  G: "\u540E\u536B",
  F: "\u524D\u950B",
  "G-F": "\u950B\u536B\u6447\u6446",
  "F-C": "\u950B\u7EBF/\u4E2D\u950B"
};
var curSeasonCache;
async function currentSeason() {
  if (curSeasonCache && Date.now() - curSeasonCache.at < 6e5) return curSeasonCache.v;
  const [r] = await q(`SELECT coalesce((SELECT max(season) FROM games), 2027) AS s`);
  curSeasonCache = { v: Number(r.s), at: Date.now() };
  return curSeasonCache.v;
}
var seasonOf = async (r) => Number(r.query.season) > 1990 ? Number(r.query.season) : await currentSeason();
var typeOf = (r) => [1, 2, 3, 5].includes(Number(r.query.season_type)) ? Number(r.query.season_type) : 2;
async function meta() {
  const season = await currentSeason();
  const seasons = await q(`SELECT season, array_agg(DISTINCT season_type ORDER BY season_type) AS types FROM (
    SELECT season, season_type FROM games UNION SELECT season, season_type FROM player_season_stats
  ) x GROUP BY season ORDER BY season DESC`);
  const teamsRows = await q(`SELECT id AS team_id, abbr, name_zh, short_name_zh, conference, division, division_zh FROM teams ORDER BY id`);
  const cats = (t) => LEADER_CATS.filter((c) => c.type === t && c.key !== "per" && c.key !== "nba_rating" && c.key !== "usage_rate" && c.key !== "vorp" && c.key !== "reb_rate" && c.key !== "pts_per_poss").map((c) => ({ key: c.key, kind: c.kind, ...STAT_LABELS[c.key] }));
  const advCats = LEADER_CATS.filter((c) => c.type === "advanced").map((c) => ({ key: c.key, kind: c.kind, ...STAT_LABELS[c.key] }));
  const [sync] = await q(`SELECT source, job_type AS job, finished_at, status FROM sync_runs WHERE status='ok' ORDER BY finished_at DESC LIMIT 1`);
  return json(200, {
    current_season: season,
    current_season_label: seasonLabel(season),
    today_et: etToday(),
    seasons: seasons.length ? seasons.map((s) => ({ season: s.season, label: seasonLabel(s.season), types: s.types })) : [{ season, label: seasonLabel(season), types: [2] }],
    season_types: SEASON_TYPES,
    leader_categories: { basic: cats("basic"), advanced: advCats },
    positions_zh: POSITIONS_ZH,
    injury_status_zh: INJURY_ZH,
    game_status_zh: STATUS_ZH,
    conferences_zh: { East: "\u4E1C\u90E8", West: "\u897F\u90E8" },
    stat_labels: STAT_LABELS,
    teams_zh: Object.fromEntries(teamsRows.map((t) => [t.team_id, t])),
    last_sync: sync ?? null
  }, MID);
}
async function teams(r) {
  const season = await seasonOf(r);
  const rows = await q(`SELECT ${TEAM_FULL} FROM teams t ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr`);
  return json(200, { season, teams: rows }, MID);
}
async function teamDetail(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid team id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const [t] = await q(`SELECT ${TEAM_FULL}, t.venue, t.coaches, t.executives, t.record_splits AS record FROM teams t WHERE t.id=$1`, [id]);
  if (!t) return err(404, "not_found", "team not found");
  const roster = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name, p.jersey, p.position, p.position_zh,
      (p.bio->>'age')::int AS age, p.bio->>'height' AS height, p.bio->>'weight' AS weight,
      (p.bio->>'experience')::int AS experience, p.bio->>'college' AS college,
      p.salary, p.headshot_url, p.injury,
      CASE WHEN s.player_id IS NULL THEN NULL ELSE json_build_object(
        'gp', s.gp, 'gs', s.gs, 'min', s.min, 'pts', s.pts, 'reb', s.reb, 'oreb', s.oreb, 'dreb', s.dreb,
        'ast', s.ast, 'stl', s.stl, 'blk', s.blk, 'tov', s.tov, 'pf', s.pf,
        'fg_pct', s.fg_pct, 'fg3_pct', s.fg3_pct, 'ft_pct', s.ft_pct
      ) END AS averages
    FROM players p
    LEFT JOIN player_season_stats s ON s.player_id=p.id AND s.season=$2 AND s.season_type=$3
    WHERE p.team_id=$1 AND p.is_active
    ORDER BY s.pts DESC NULLS LAST, p.name
  `, [id, season, stype]);
  const schedule = await q(`
    SELECT g.id, g.game_date AS date, g.start_time, g.state, g.status, g.status_zh, g.status_detail,
      CASE WHEN g.home_team_id=$1 THEN 'home' ELSE 'away' END AS home_away,
      CASE WHEN g.home_team_id=$1 THEN ${TEAM_BRIEF("a")} ELSE ${TEAM_BRIEF("h")} END AS opponent,
      CASE WHEN g.home_team_id=$1 THEN g.home_score ELSE g.away_score END AS team_score,
      CASE WHEN g.home_team_id=$1 THEN g.away_score ELSE g.home_score END AS opp_score,
      CASE WHEN g.state='final' THEN (CASE WHEN (g.home_team_id=$1 AND g.home_score > g.away_score) OR (g.away_team_id=$1 AND g.away_score > g.home_score) THEN 'W' ELSE 'L' END) END AS result
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE g.season=$2 AND (g.home_team_id=$1 OR g.away_team_id=$1)
    ORDER BY g.start_time ASC
  `, [id, season]);
  const [ts] = await q(`SELECT * FROM team_season_stats WHERE team_id=$1 AND season=$2 AND season_type=$3`, [id, season, stype]);
  const team_stats = ts ? {
    season,
    season_type: stype,
    gp: ts.gp,
    stats: ts.ranks || {},
    from_box_scores: { gp: ts.gp, pts: ts.pts, reb: ts.reb, ast: ts.ast, stl: ts.stl, blk: ts.blk, tov: ts.tov, fg_pct: ts.fg_pct, fg3_pct: ts.fg3_pct, ft_pct: ts.ft_pct, oreb: ts.oreb, opp_pts: ts.opp_pts }
  } : null;
  return json(200, { team: t, executives: t.executives, roster, schedule, team_stats }, MID);
}
async function standings(r) {
  const season = await seasonOf(r);
  const rows = await q(`
    SELECT t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.logo_url, t.color, t.conference, t.standing
    FROM teams t
    ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr
  `);
  const mapConf = (conf, name, name_zh) => ({
    name,
    abbr: conf,
    name_zh,
    teams: rows.filter((x) => x.conference === conf).map((x, idx) => {
      const s = x.standing || {};
      return {
        rank: s.conf_rank ?? idx + 1,
        team: { id: x.id, abbr: x.abbr, name: x.name, name_zh: x.name_zh, short_name: x.short_name, short_name_zh: x.short_name_zh, logo_url: x.logo_url, color: x.color },
        wins: s.wins ?? 0,
        losses: s.losses ?? 0,
        win_pct: s.win_pct ?? 0,
        games_behind: s.games_behind ?? 0,
        home: s.home ?? "0-0",
        away: s.away ?? "0-0",
        conf: s.conf ?? "0-0",
        div: s.div ?? "0-0",
        last10: s.last10 ?? "0-0",
        streak: s.streak ?? "-",
        ppg: s.ppg ?? null,
        opp_ppg: s.opp_ppg ?? null,
        diff: s.diff ?? null,
        seed: s.seed ?? idx + 1,
        clincher: s.clincher ?? null
      };
    })
  });
  return json(200, {
    season,
    conferences: [mapConf("East", "Eastern Conference", "\u4E1C\u90E8"), mapConf("West", "Western Conference", "\u897F\u90E8")]
  }, MID);
}
async function teamStats(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const rows = await q(`
    SELECT s.*, ${TEAM_BRIEF("t")} AS team
    FROM team_season_stats s
    JOIN teams t ON t.id=s.team_id
    WHERE s.season=$1 AND s.season_type=$2
  `, [season, stype]);
  const defs = [
    { key: "pts", zh: "\u5F97\u5206", en: "Points", order: "desc" },
    { key: "reb", zh: "\u7BEE\u677F", en: "Rebounds", order: "desc" },
    { key: "ast", zh: "\u52A9\u653B", en: "Assists", order: "desc" },
    { key: "stl", zh: "\u62A2\u65AD", en: "Steals", order: "desc" },
    { key: "blk", zh: "\u76D6\u5E3D", en: "Blocks", order: "desc" },
    { key: "tov", zh: "\u5931\u8BEF", en: "Turnovers", order: "asc" },
    { key: "fg_pct", zh: "\u6295\u7BEE\u547D\u4E2D\u7387", en: "FG%", order: "desc" },
    { key: "fg3_pct", zh: "\u4E09\u5206\u547D\u4E2D\u7387", en: "3P%", order: "desc" },
    { key: "ft_pct", zh: "\u7F5A\u7403\u547D\u4E2D\u7387", en: "FT%", order: "desc" },
    { key: "oreb", zh: "\u524D\u573A\u7BEE\u677F", en: "OREB", order: "desc" },
    { key: "opp_pts", zh: "\u5931\u5206", en: "Opp Points", order: "asc" }
  ];
  const categories = defs.map((d) => {
    const valid = rows.filter((x) => x[d.key] != null);
    valid.sort((a, b) => d.order === "asc" ? a[d.key] - b[d.key] : b[d.key] - a[d.key]);
    return {
      ...d,
      teams: valid.map((x, idx) => ({ rank: idx + 1, team: x.team, value: x[d.key], gp: x.gp }))
    };
  });
  return json(200, { season, season_type: stype, source: "box", categories }, MID);
}
async function players(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const limit = Math.min(600, Math.max(1, Number(r.query.limit) || 50));
  const offset = Math.max(0, Number(r.query.offset) || 0);
  const qStr = (r.query.q || "").trim().toLowerCase();
  const teamId = isId(r.query.team) ? Number(r.query.team) : null;
  const pos = (r.query.position || "").trim().toUpperCase();
  const where = ["p.is_active"];
  const params = [season, stype];
  if (qStr) {
    params.push(`%${qStr}%`);
    where.push(`(lower(p.name) LIKE $${params.length} OR lower(coalesce(p.name_zh,'')) LIKE $${params.length})`);
  }
  if (teamId) {
    params.push(teamId);
    where.push(`p.team_id = $${params.length}`);
  }
  if (pos) {
    params.push(pos);
    where.push(`(p.pos_group = $${params.length} OR p.position = $${params.length})`);
  }
  const sqlWhere = where.join(" AND ");
  const [{ total }] = await q(`SELECT count(*)::int AS total FROM players p WHERE ${sqlWhere}`, params.slice(2).length ? params.slice(2) : []);
  const listParams = [season, stype, limit, offset];
  let idx = 4;
  const w2 = ["p.is_active"];
  if (qStr) {
    listParams.push(`%${qStr}%`);
    w2.push(`(lower(p.name) LIKE $${++idx} OR lower(coalesce(p.name_zh,'')) LIKE $${idx})`);
  }
  if (teamId) {
    listParams.push(teamId);
    w2.push(`p.team_id = $${++idx}`);
  }
  if (pos) {
    listParams.push(pos);
    w2.push(`(p.pos_group = $${++idx} OR p.position = $${idx})`);
  }
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.last_name, p.short_name, p.position, p.pos_group, p.position_zh, p.jersey,
      p.headshot_url, p.salary, p.injury_status, p.injury_status_zh, p.injury,
      (p.bio->>'age')::int AS age, p.bio->>'height' AS height,
      CASE WHEN t.id IS NULL THEN NULL ELSE ${TEAM_BRIEF("t")} END AS team,
      s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.gp
    FROM players p
    LEFT JOIN teams t ON t.id=p.team_id
    LEFT JOIN player_season_stats s ON s.player_id=p.id AND s.season=$1 AND s.season_type=$2
    WHERE ${w2.join(" AND ")}
    ORDER BY s.pts DESC NULLS LAST, p.name
    LIMIT $3 OFFSET $4
  `, listParams);
  return json(200, { total, players: rows }, MID);
}
async function playerDetail(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid player id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const [p] = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name,
      p.position, p.position_zh, p.jersey, p.headshot_url, p.salary, p.status, p.injury, p.bio, p.contracts,
      CASE WHEN t.id IS NULL THEN NULL ELSE ${TEAM_BRIEF("t")} END AS team
    FROM players p
    LEFT JOIN teams t ON t.id=p.team_id
    WHERE p.id=$1
  `, [id]);
  if (!p) return err(404, "not_found", "player not found");
  const bio = p.bio || {};
  const playerObj = {
    id: p.id,
    name: p.name,
    name_zh: p.name_zh,
    first_name: p.first_name,
    last_name: p.last_name,
    short_name: p.short_name,
    team: p.team,
    position: p.position,
    position_zh: p.position_zh,
    jersey: p.jersey,
    headshot_url: p.headshot_url,
    height_in: bio.height_in ?? null,
    height: bio.height ?? null,
    weight_lb: bio.weight_lb ?? null,
    weight: bio.weight ?? null,
    birth_date: bio.birth_date ?? null,
    age: bio.age ?? null,
    birth_place: bio.birth_place ?? null,
    college: bio.college ?? null,
    draft: bio.draft ?? null,
    experience: bio.experience ?? null,
    debut_year: bio.debut_year ?? null,
    status: p.status,
    salary: p.salary,
    injury: p.injury,
    contracts: p.contracts || []
  };
  const [st] = await q(`SELECT * FROM player_season_stats WHERE player_id=$1 AND season=$2 AND season_type=$3`, [id, season, stype]);
  const ranks = st?.ranks || {};
  const pack = (keys) => {
    if (!st) return {};
    const out = {};
    for (const k of keys) {
      if (st[k] != null) out[k] = { value: st[k], rank: ranks[k] ?? null };
    }
    return out;
  };
  const [{ total_qualified }] = await q(`SELECT count(*)::int AS total_qualified FROM player_season_stats WHERE season=$1 AND season_type=$2 AND qualified`, [season, stype]);
  const seasons = await q(`
    SELECT s.season, s.season_type, t.abbr AS team_abbr, s.gp, s.gs, s.min, s.pts, s.reb, s.ast, s.stl, s.blk, s.tov,
      s.fg_pct, s.fg3_pct, s.ft_pct, s.ts_pct, s.efg_pct
    FROM player_season_stats s
    LEFT JOIN teams t ON t.id=s.team_id
    WHERE s.player_id=$1
    ORDER BY s.season DESC, s.season_type ASC
  `, [id]);
  const game_log = await loadGameLog(id, season, stype);
  return json(200, {
    player: playerObj,
    season,
    season_type: stype,
    averages: pack(BASIC_AVG),
    advanced: pack(ADV),
    rank_pool: { qualified: Boolean(st?.qualified), players: total_qualified },
    seasons: seasons.map((s) => ({ ...s, label: seasonLabel(s.season) })),
    game_log
  }, MID);
}
async function loadGameLog(id, season, stype) {
  return q(`
    SELECT g.id AS game_id, g.game_date AS date, g.start_time,
      CASE WHEN g.home_team_id=s.team_id THEN 'home' ELSE 'away' END AS home_away,
      CASE WHEN g.home_team_id=s.team_id THEN ${TEAM_BRIEF("a")} ELSE ${TEAM_BRIEF("h")} END AS opponent,
      CASE WHEN g.state='final' THEN (CASE WHEN (g.home_team_id=s.team_id AND g.home_score > g.away_score) OR (g.away_team_id=s.team_id AND g.away_score > g.home_score) THEN 'W' ELSE 'L' END) END AS result,
      CASE WHEN g.home_team_id=s.team_id THEN g.home_score || '-' || g.away_score ELSE g.away_score || '-' || g.home_score END AS score,
      s.starter, s.minutes AS min, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
      s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
    FROM player_game_stats s
    JOIN games g ON g.id=s.game_id
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE s.player_id=$1 AND g.season=$2 AND g.season_type=$3 AND NOT s.dnp
    ORDER BY g.start_time DESC
  `, [id, season, stype]);
}
async function playerGamelog(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid player id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const game_log = await loadGameLog(id, season, stype);
  return json(200, { player_id: Number(id), season, season_type: stype, game_log }, MID);
}
async function leaders(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const cat = r.query.category;
  const kind = r.query.type === "advanced" ? "advanced" : "basic";
  const limit = Math.min(100, Math.max(1, Number(r.query.limit) || (cat ? 30 : 5)));
  const buildCat = async (c) => {
    const rows = await q(`
      SELECT s.${c.col} AS value, s.gp, s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.fg_pct, s.fg3_pct, s.ft_pct,
        json_build_object('id',p.id,'name',p.name,'name_zh',p.name_zh,'last_name',p.last_name,'short_name',p.short_name,'headshot_url',p.headshot_url,'position',p.position) AS player,
        ${TEAM_BRIEF("t")} AS team
      FROM player_season_stats s
      JOIN players p ON p.id=s.player_id
      LEFT JOIN teams t ON t.id=s.team_id
      WHERE s.season=$1 AND s.season_type=$2 AND s.${c.col} IS NOT NULL
      ORDER BY s.${c.col} DESC
      LIMIT $3
    `, [season, stype, limit]);
    return rows.map((row, idx) => ({
      rank: idx + 1,
      value: row.value,
      gp: row.gp,
      player: row.player,
      team: row.team,
      stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct }
    }));
  };
  if (cat) {
    const c = LEADER_CATS.find((x) => x.key === cat);
    if (!c) return err(400, "bad_category", `unknown category: ${cat}`);
    return json(200, {
      season,
      season_type: stype,
      category: { key: c.key, ...STAT_LABELS[c.key], type: c.type },
      leaders: await buildCat(c)
    }, MID);
  }
  const allRows = await q(`
    SELECT s.*,
      json_build_object('id',p.id,'name',p.name,'name_zh',p.name_zh,'last_name',p.last_name,'short_name',p.short_name,'headshot_url',p.headshot_url,'position',p.position) AS player,
      ${TEAM_BRIEF("t")} AS team
    FROM player_season_stats s
    JOIN players p ON p.id=s.player_id
    LEFT JOIN teams t ON t.id=s.team_id
    WHERE s.season=$1 AND s.season_type=$2
  `, [season, stype]);
  const targetCats = LEADER_CATS.filter((c) => c.type === kind);
  const categories = targetCats.map((c) => {
    const sorted = allRows.filter((row) => row[c.col] != null).sort((a, b) => Number(b[c.col]) - Number(a[c.col])).slice(0, limit).map((row, idx) => ({
      rank: idx + 1,
      value: row[c.col],
      gp: row.gp,
      player: row.player,
      team: row.team,
      stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct }
    }));
    return { key: c.key, ...STAT_LABELS[c.key], leaders: sorted };
  });
  return json(200, { season, season_type: stype, type: kind, categories: categories.filter((c) => c.leaders.length > 0) }, MID);
}
async function games(r) {
  const { date, from, to, team } = r.query;
  let sqlWhere = "";
  const params = [];
  if (isDate(from) && isDate(to)) {
    params.push(from, to);
    sqlWhere = "g.game_date BETWEEN $1 AND $2";
  } else if (isId(team)) {
    const season = await seasonOf(r);
    params.push(team, season);
    sqlWhere = "(g.home_team_id=$1 OR g.away_team_id=$1) AND g.season=$2";
  } else {
    const d = isDate(date) ? date : etToday();
    params.push(d);
    sqlWhere = "g.game_date = $1";
  }
  const rows = await q(`
    SELECT g.id, g.game_date AS date, g.start_time, g.state, g.status, g.status_zh, g.status_detail,
      g.period, g.clock, g.season, g.season_type, g.leaders, g.meta,
      (SELECT count(*)::int FROM public.player_game_stats s WHERE s.game_id = g.id) AS stats_count,
      json_build_object('id',h.id,'abbr',h.abbr,'name',h.name,'name_zh',h.name_zh,'short_name',h.short_name,'short_name_zh',h.short_name_zh,'logo_url',h.logo_url,'color',h.color,'score',g.home_score,'record',g.home_record,'linescores',g.linescores->'home','winner',g.state='final' AND g.home_score>g.away_score) AS home,
      json_build_object('id',a.id,'abbr',a.abbr,'name',a.name,'name_zh',a.name_zh,'short_name',a.short_name,'short_name_zh',a.short_name_zh,'logo_url',a.logo_url,'color',a.color,'score',g.away_score,'record',g.away_record,'linescores',g.linescores->'away','winner',g.state='final' AND g.away_score>g.home_score) AS away
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE ${sqlWhere}
    ORDER BY g.start_time ASC
  `, params);
  const list = rows.map((g) => ({
    ...g,
    box_status: classifyGameReadiness({ game_id: g.id, game_state: g.state, game_box_status: g.meta?.box_status, game_stats_count: g.stats_count }),
    venue: g.meta?.venue ?? null,
    odds: g.meta?.odds?.[0] ?? null
  }));
  return json(200, { date: date || null, games: list }, SHORT);
}
async function gameDetail(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid game id");
  const [g] = await q(`
    SELECT g.*,
      json_build_object('id',h.id,'abbr',h.abbr,'name',h.name,'name_zh',h.name_zh,'short_name',h.short_name,'short_name_zh',h.short_name_zh,'logo_url',h.logo_url,'color',h.color,'score',g.home_score,'record',g.home_record,'linescores',g.linescores->'home') AS home,
      json_build_object('id',a.id,'abbr',a.abbr,'name',a.name,'name_zh',a.name_zh,'short_name',a.short_name,'short_name_zh',a.short_name_zh,'logo_url',a.logo_url,'color',a.color,'score',g.away_score,'record',g.away_record,'linescores',g.linescores->'away') AS away
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE g.id=$1
  `, [id]);
  if (!g) return err(404, "not_found", "game not found");
  const boxRows = await q(`
    SELECT s.*, p.name, p.name_zh, p.last_name, p.short_name, p.jersey, p.position, p.headshot_url
    FROM player_game_stats s
    JOIN players p ON p.id=s.player_id
    WHERE s.game_id=$1
    ORDER BY s.starter DESC, s.minutes DESC NULLS LAST, s.pts DESC NULLS LAST
  `, [id]);
  const groupBox = (tid) => {
    const players2 = boxRows.filter((x) => x.team_id === tid);
    const played = players2.filter((x) => !x.dnp);
    const sum = (k) => played.reduce((acc, row) => acc + (Number(row[k]) || 0), 0);
    return {
      team_id: tid,
      players: players2.map(({ minutes, ...x }) => ({ ...x, min: minutes })),
      totals: played.length ? { pts: sum("pts"), reb: sum("reb"), ast: sum("ast"), stl: sum("stl"), blk: sum("blk"), tov: sum("tov"), fgm: sum("fgm"), fga: sum("fga"), fg3m: sum("fg3m"), fg3a: sum("fg3a"), ftm: sum("ftm"), fta: sum("fta") } : null
    };
  };
  const team_stats = (g.team_stats || []).map((ts) => ({
    ...ts,
    team_id: ts.team_id ?? (ts.home_away === "home" ? g.home_team_id : g.away_team_id)
  }));
  const m = g.meta || {};
  return json(200, {
    game: {
      id: g.id,
      date: g.game_date,
      start_time: g.start_time,
      state: g.state,
      status: g.status,
      status_zh: g.status_zh,
      status_detail: g.status_detail,
      period: g.period,
      clock: g.clock,
      season: g.season,
      season_type: g.season_type,
      home: g.home,
      away: g.away,
      venue: m.venue ?? null,
      attendance: m.attendance ?? null,
      neutral_site: m.neutral_site ?? false,
      officials: m.officials ?? [],
      broadcasts: m.broadcasts ?? [],
      odds: m.odds ?? [],
      season_series: m.season_series ?? []
    },
    team_stats,
    box: [groupBox(g.away_team_id), groupBox(g.home_team_id)],
    leaders: g.leaders?.detail ?? [],
    injuries: m.injuries ?? [],
    win_probability: g.win_probability ?? [],
    plays: r.query.plays === "0" ? void 0 : g.plays ?? []
  }, g.state === "final" ? LONG : SHORT);
}
async function gamePlays(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid game id");
  const [g] = await q(`SELECT state, plays FROM games WHERE id=$1`, [id]);
  if (!g) return err(404, "not_found", "game not found");
  const since = Number(r.query.since) || 0;
  const plays = (g.plays || []).filter((p) => (p.seq || 0) > since);
  return json(200, { game_id: Number(id), plays }, g.state === "final" ? LONG : SHORT);
}
async function injuries() {
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.position, p.headshot_url, p.injury_status, p.injury_status_zh, p.injury,
      ${TEAM_BRIEF("t")} AS team
    FROM players p
    JOIN teams t ON t.id=p.team_id
    WHERE p.injury_status IS NOT NULL
    ORDER BY t.id, p.name
  `);
  const byTeam = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!byTeam.has(r.team.id)) byTeam.set(r.team.id, { team: r.team, injuries: [] });
    const inj = r.injury || {};
    byTeam.get(r.team.id).injuries.push({
      player: { id: r.id, name: r.name, name_zh: r.name_zh, position: r.position, headshot_url: r.headshot_url },
      status: r.injury_status,
      status_zh: r.injury_status_zh || INJURY_ZH[r.injury_status] || r.injury_status,
      date: inj.date ?? null,
      type: inj.type ?? null,
      detail: inj.detail ?? null,
      side: inj.side ?? null,
      return_date: inj.return_date ?? null,
      short_comment: inj.short_comment ?? null
    });
  }
  return json(200, { updated_at: (/* @__PURE__ */ new Date()).toISOString(), teams: Array.from(byTeam.values()) }, MID);
}
var SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || "liuyang19900520@gmail.com").toLowerCase();
var SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || "https://mskiqxypbmgcgxhziqjh.supabase.co";
var SUPABASE_ANON_KEY = process.env.TARO_APP_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY";
var WECHAT_APPID = (process.env.WECHAT_APPID || "wxd1f487978b59e764").trim();
var WECHAT_APPSECRET = (process.env.WECHAT_APPSECRET || "").trim();
var DEFAULT_SALARY_CAP = 185e6;
var WX_TOKEN_TTL_SEC = 30 * 24 * 3600;
function wxSigningKey() {
  const secret = (process.env.APP_JWT_SECRET || WECHAT_APPSECRET || "").trim();
  if (!secret) return null;
  return (0, import_node_crypto.createHash)("sha256").update(`nba-v2-wx-jwt:${secret}`).digest();
}
function signWxToken(userId, openid) {
  const key = wxSigningKey();
  if (!key) throw new Error("Missing WECHAT_APPSECRET / APP_JWT_SECRET");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, openid, prv: "wechat_mp", exp: Math.floor(Date.now() / 1e3) + WX_TOKEN_TTL_SEC })
  ).toString("base64url");
  const sig = (0, import_node_crypto.createHmac)("sha256", key).update(payload).digest("base64url");
  return `wx.${payload}.${sig}`;
}
function verifyWxToken(token) {
  if (!token.startsWith("wx.")) return null;
  const key = wxSigningKey();
  if (!key) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = (0, import_node_crypto.createHmac)("sha256", key).update(payload).digest();
  let got;
  try {
    got = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (got.length !== expected.length || !(0, import_node_crypto.timingSafeEqual)(got, expected)) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!obj?.sub || !obj?.exp || obj.exp < Math.floor(Date.now() / 1e3)) return null;
    return { sub: String(obj.sub), openid: String(obj.openid || "") };
  } catch {
    return null;
  }
}
function parseBody(req) {
  if (!req.body) return {};
  try {
    return JSON.parse(req.body);
  } catch {
    return {};
  }
}
function bearerToken(req) {
  const raw = req.headers?.authorization || req.headers?.Authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  return authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}
async function getAuthUser(req) {
  const token = bearerToken(req);
  if (!token) return null;
  if (token.startsWith("wx.")) {
    const verified = verifyWxToken(token);
    if (!verified) return null;
    const [row] = await q(
      `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
         (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
       FROM public.users u WHERE u.id = $1::uuid AND u.deleted_at IS NULL`,
      [verified.sub]
    );
    if (!row) return null;
    return {
      id: row.id,
      email: String(row.email || "").toLowerCase(),
      nickname: row.nickname || "\u5FAE\u4FE1\u7403\u8FF7",
      avatar_url: row.avatar_url ?? null,
      friend_code: row.friend_code ?? null,
      openid: verified.openid || null
    };
  }
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}
    }
  });
  if (!r.ok) return null;
  const u = await r.json();
  if (!u?.id) return null;
  const email = String(u.email || "").toLowerCase();
  const meta2 = u.user_metadata || {};
  const nickname = String(meta2.full_name || meta2.name || (email ? email.split("@")[0] : "NBA \u7403\u8FF7")).slice(0, 60);
  const avatarUrl = meta2.avatar_url || meta2.picture || null;
  const [existing] = await q(
    `SELECT id, deleted_at FROM public.users WHERE id = $1::uuid`,
    [u.id]
  );
  if (existing?.deleted_at) return null;
  const [savedUser] = await q(
    `INSERT INTO public.users (id, nickname, avatar_url) VALUES ($1::uuid, $2, $3)
     ON CONFLICT (id) DO UPDATE SET nickname = COALESCE(NULLIF(public.users.nickname, 'NBA Fan'), EXCLUDED.nickname),
       avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url)
     RETURNING id, nickname, avatar_url, friend_code`,
    [u.id, nickname, avatarUrl]
  );
  if (email) {
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, meta)
       VALUES ($1::uuid, 'email', $2, $3::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), meta = EXCLUDED.meta`,
      [u.id, email, JSON.stringify({ auth_provider: u.app_metadata?.provider || "google" })]
    );
  }
  return {
    id: u.id,
    email,
    nickname: savedUser?.nickname || nickname,
    avatar_url: savedUser?.avatar_url ?? avatarUrl,
    friend_code: savedUser?.friend_code ?? null
  };
}
async function wechatLogin(req) {
  if (!WECHAT_APPSECRET) {
    return err(503, "wechat_not_configured", "\u670D\u52A1\u7AEF\u5C1A\u672A\u914D\u7F6E WECHAT_APPSECRET\uFF0C\u8BF7\u5148\u5728 Vercel \u73AF\u5883\u53D8\u91CF\u4E2D\u914D\u7F6E\u540E\u518D\u4F7F\u7528\u5FAE\u4FE1\u767B\u5F55");
  }
  const body = parseBody(req);
  const code = String(body.code || "").trim();
  if (!code) return err(400, "bad_code", "\u7F3A\u5C11\u5FAE\u4FE1\u767B\u5F55 code");
  const reqNickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const reqAvatar = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";
  const wxUrl = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(WECHAT_APPID)}&secret=${encodeURIComponent(WECHAT_APPSECRET)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const wxRes = await fetch(wxUrl);
  const wxData = await wxRes.json().catch(() => ({}));
  if (!wxRes.ok || wxData.errcode || !wxData.openid) {
    return err(400, "wechat_auth_failed", `\u5FAE\u4FE1\u767B\u5F55\u6821\u9A8C\u5931\u8D25: ${wxData.errmsg || wxData.errcode || wxRes.status}`);
  }
  const openid = String(wxData.openid);
  const unionid = wxData.unionid ? String(wxData.unionid) : null;
  const [existingIdentity] = await q(
    `SELECT user_id FROM public.user_identities WHERE provider = 'wechat_mp' AND provider_uid = $1`,
    [openid]
  );
  const currentAuthed = await getAuthUser(req);
  let userId;
  let bound = false;
  if (currentAuthed) {
    if (existingIdentity && existingIdentity.user_id !== currentAuthed.id) {
      return err(409, "wechat_already_bound", "\u8BE5\u5FAE\u4FE1\u5DF2\u7ED1\u5B9A\u5176\u4ED6\u8D26\u53F7\uFF0C\u8BF7\u76F4\u63A5\u9000\u51FA\u540E\u4F7F\u7528\u5FAE\u4FE1\u4E00\u952E\u767B\u5F55");
    }
    userId = currentAuthed.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), unionid = COALESCE(EXCLUDED.unionid, public.user_identities.unionid)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })]
    );
    bound = true;
  } else if (existingIdentity?.user_id) {
    userId = existingIdentity.user_id;
    await q(
      `UPDATE public.user_identities SET last_login_at = now(), unionid = COALESCE($2, unionid)
       WHERE provider = 'wechat_mp' AND provider_uid = $1`,
      [openid, unionid]
    );
  } else {
    const defaultNick = reqNickname || `\u5FAE\u4FE1\u7403\u8FF7_${openid.slice(-4)}`;
    const [created] = await q(
      `INSERT INTO public.users (nickname, avatar_url) VALUES ($1, $2) RETURNING id`,
      [defaultNick, reqAvatar || null]
    );
    userId = created.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })]
    );
  }
  if (reqNickname || reqAvatar) {
    await q(
      `UPDATE public.users SET
         nickname = COALESCE(NULLIF($2, ''), nickname),
         avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
       WHERE id = $1::uuid`,
      [userId, reqNickname, reqAvatar]
    );
  }
  const [userRow] = await q(
    `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
       (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
     FROM public.users u WHERE u.id = $1::uuid`,
    [userId]
  );
  const accessToken = signWxToken(userId, openid);
  return json(200, {
    access_token: accessToken,
    bound,
    user: {
      id: userRow.id,
      email: userRow.email || void 0,
      name: userRow.nickname,
      avatar_url: userRow.avatar_url || void 0,
      friend_code: userRow.friend_code || void 0,
      openid,
      provider: "wechat_mp"
    }
  }, "no-store");
}
async function updateMe(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const nickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const avatarUrl = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";
  if (!nickname && !avatarUrl) return err(400, "bad_body", "\u8BF7\u8F93\u5165\u8981\u66F4\u65B0\u7684\u6635\u79F0\u6216\u5934\u50CF");
  const [saved] = await q(
    `UPDATE public.users SET
       nickname = COALESCE(NULLIF($2, ''), nickname),
       avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
     WHERE id = $1::uuid
     RETURNING id, nickname, avatar_url, friend_code`,
    [user.id, nickname, avatarUrl]
  );
  return json(200, { user: { ...user, nickname: saved.nickname, avatar_url: saved.avatar_url, friend_code: saved.friend_code } }, "no-store");
}
async function deleteMe(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  await q(`DELETE FROM public.user_identities WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.group_members WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.friendships WHERE requester_id = $1::uuid OR addressee_id = $1::uuid`, [user.id]).catch(() => {
  });
  await q(`DELETE FROM public.lineups WHERE user_id = $1::uuid`, [user.id]);
  await q(
    `UPDATE public.users SET deleted_at = now(), nickname = 'Deleted User', avatar_url = NULL WHERE id = $1::uuid`,
    [user.id]
  );
  return json(200, { ok: true, deleted: true }, "no-store");
}
async function requireUser(req) {
  const token = bearerToken(req);
  if (!token) return err(401, "unauthorized", "\u8BF7\u5148\u767B\u5F55\u540E\u518D\u64CD\u4F5C");
  const u = await getAuthUser(req);
  if (!u) return err(401, "unauthorized", "\u767B\u5F55\u51ED\u8BC1\u5DF2\u8FC7\u671F\u6216\u65E0\u6548");
  return u;
}
async function requireSuperAdmin(req) {
  const u = await requireUser(req);
  if ("status" in u) return u;
  if (!u.email || u.email !== SUPER_ADMIN_EMAIL) {
    return err(403, "forbidden", "\u4EC5\u8D85\u7EA7\u7BA1\u7406\u5458\u53EF\u8BBF\u95EE");
  }
  return u;
}
async function adminSyncStatus(req) {
  const auth = await requireSuperAdmin(req);
  if ("status" in auth) return auth;
  const today = etToday();
  const [counts] = await q(`
    SELECT
      (SELECT count(*)::int FROM public.teams) AS teams,
      (SELECT count(*)::int FROM public.players) AS players,
      (SELECT count(*)::int FROM public.players WHERE salary IS NOT NULL AND salary > 0) AS players_with_salary,
      (SELECT count(*)::int FROM public.player_season_stats WHERE pts IS NOT NULL) AS players_with_stats,
      (SELECT count(*)::int FROM public.games) AS games,
      (SELECT count(*)::int FROM public.games WHERE status = 'scheduled') AS games_scheduled,
      (SELECT count(*)::int FROM public.games WHERE status = 'final') AS games_final,
      (SELECT count(*)::int FROM public.player_game_stats) AS player_game_stats,
      (SELECT count(*)::int FROM public.players WHERE injury_status IS NOT NULL) AS injuries
  `);
  const upcoming = await q(`
    SELECT game_date::text AS date,
           MIN(start_time) AS first_tipoff,
           count(*)::int AS total,
           count(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
           count(*) FILTER (WHERE status = 'final')::int AS final
    FROM public.games
    WHERE game_date >= $1::date AND game_date <= ($1::date + interval '7 days')
    GROUP BY game_date
    ORDER BY game_date ASC
  `, [today]);
  const runs = await q(`
    SELECT id, source, job_type, scope, status, items_synced, error, started_at, finished_at
    FROM public.sync_runs
    ORDER BY started_at DESC
    LIMIT 30
  `);
  const [dbSize] = await q(`
    SELECT pg_database_size(current_database())::bigint AS db_bytes,
           pg_total_relation_size('public.games')::bigint AS games_bytes,
           pg_total_relation_size('public.player_game_stats')::bigint AS pgs_bytes,
           pg_total_relation_size('public.players')::bigint AS players_bytes
  `);
  const toMb = (b) => Math.round(Number(b || 0) / (1024 * 1024) * 10) / 10;
  const dbMb = toMb(dbSize?.db_bytes || 0);
  return json(200, {
    admin_email: auth.email,
    today_et: today,
    counts,
    db_usage: {
      db_mb: dbMb,
      limit_mb: 500,
      pct: Math.round(dbMb / 500 * 1e3) / 10,
      games_mb: toMb(dbSize?.games_bytes || 0),
      player_game_stats_mb: toMb(dbSize?.pgs_bytes || 0),
      players_mb: toMb(dbSize?.players_bytes || 0)
    },
    upcoming_by_date: upcoming,
    recent_runs: runs
  }, "no-store");
}
async function adminSync(req) {
  const auth = await requireSuperAdmin(req);
  if ("status" in auth) return auth;
  const body = parseBody(req);
  const mode = body.mode === "schedule" ? "schedule" : body.mode === "full" ? "full" : "live";
  const argv = mode === "schedule" ? ["--provider=hupu", "--days-back=1", "--ahead=7", "--enrich=0", "--no-agg"] : mode === "full" ? ["--provider=hupu", "--days-back=1", "--ahead=3"] : ["--provider=hupu", "--games-only", "--days-back=1", "--ahead=1"];
  const result = await run(argv);
  return json(200, { ok: true, mode, ...result }, "no-store");
}
async function cronSync(req) {
  const cronSecret = process.env.CRON_SECRET;
  const token = bearerToken(req);
  const isVercelCron = !!req.headers?.["x-vercel-cron"];
  if (cronSecret) {
    if (token !== cronSecret) return err(401, "unauthorized", "invalid cron secret");
  } else if (!isVercelCron) {
    const auth = await requireSuperAdmin(req);
    if ("status" in auth) return auth;
  }
  const result = await run(["--provider=hupu", "--games-only", "--days-back=1", "--ahead=2"]);
  return json(200, { ok: true, ...result }, "no-store");
}
async function hydratePlayersByIds(ids, season) {
  if (!ids.length) return /* @__PURE__ */ new Map();
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name, p.position, p.pos_group, p.position_zh,
      p.jersey, p.headshot_url, p.salary, p.injury_status, p.injury_status_zh, p.injury,
      ${TEAM_BRIEF("t")} AS team,
      s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.gp
    FROM public.players p
    LEFT JOIN public.teams t ON t.id = p.team_id
    LEFT JOIN public.player_season_stats s ON s.player_id = p.id AND s.season = $2 AND s.season_type = 2
    WHERE p.id = ANY($1::bigint[])
  `, [ids, season]);
  return new Map(rows.map((r) => [Number(r.id), r]));
}
async function getMe(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const groups = await q(`
    SELECT g.id, g.name, g.invite_code, g.owner_id, g.salary_cap, g.rules, g.created_at,
      gm.role,
      (SELECT count(*)::int FROM public.group_members x WHERE x.group_id = g.id) AS member_count,
      EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = g.id AND l.locked = true) AS has_locked_history
    FROM public.groups g
    JOIN public.group_members gm ON gm.group_id = g.id
    WHERE gm.user_id = $1::uuid
    ORDER BY gm.joined_at DESC
  `, [user.id]);
  return json(200, { user, groups }, "no-store");
}
async function getGroupDetail(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const [g] = await q(
    `SELECT g.id, g.name, g.invite_code, g.owner_id, g.salary_cap, g.rules, g.created_at,
       gm.role,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = g.id AND l.locked = true) AS has_locked_history
     FROM public.groups g
     LEFT JOIN public.group_members gm ON gm.group_id = g.id AND gm.user_id = $2::uuid
     WHERE g.id = $1`,
    [id, user.id]
  );
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (!g.role) return err(403, "not_member", "\u4F60\u5DF2\u4E0D\u518D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
  const members = await q(
    `SELECT gm.user_id, gm.role, gm.joined_at, u.nickname, u.avatar_url,
       EXISTS (
         SELECT 1 FROM public.lineups l
         WHERE l.group_id = $1 AND l.user_id = gm.user_id AND l.game_date = $2::date AND l.locked = true
       ) AS has_lineup
     FROM public.group_members gm
     JOIN public.users u ON u.id = gm.user_id
     WHERE gm.group_id = $1
     ORDER BY gm.joined_at ASC`,
    [id, date]
  );
  const [slateMeta] = await q(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date]
  );
  return json(200, {
    date,
    first_tipoff: slateMeta?.first_tipoff ?? null,
    group: {
      id: g.id,
      name: g.name,
      invite_code: g.invite_code,
      owner_id: g.owner_id,
      salary_cap: Number(g.salary_cap) || DEFAULT_SALARY_CAP,
      rules: g.rules || {},
      created_at: g.created_at,
      role: g.role,
      member_count: members.length,
      has_locked_history: !!g.has_locked_history
    },
    members
  }, "no-store");
}
async function createGroup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const name = String(body.name || "").trim().slice(0, 40) || `${user.nickname} \u7684\u8001\u53CB\u5C40`;
  const cap = Math.min(3e8, Math.max(1e8, Number(body.salary_cap) || DEFAULT_SALARY_CAP));
  const rules = body.rules && typeof body.rules === "object" ? body.rules : {};
  const [group] = await q(
    `INSERT INTO public.groups (name, owner_id, salary_cap, rules)
     VALUES ($1, $2::uuid, $3, $4::jsonb)
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [name, user.id, cap, JSON.stringify(rules)]
  );
  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'owner') ON CONFLICT DO NOTHING`,
    [group.id, user.id]
  );
  return json(200, { group: { ...group, role: "owner", member_count: 1, has_locked_history: false } }, "no-store");
}
async function joinGroup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.code || "").trim().replace(/^#/, "");
  if (!code) return err(400, "bad_code", "\u8BF7\u8F93\u5165\u623F\u95F4\u9080\u8BF7\u7801");
  const [group] = await q(
    `SELECT id, name, invite_code, owner_id, salary_cap, rules, created_at,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
     FROM public.groups WHERE lower(invite_code) = lower($1)`,
    [code]
  );
  if (!group) return err(404, "not_found", `\u672A\u627E\u5230\u9080\u8BF7\u7801\u4E3A #${code} \u7684\u623F\u95F4`);
  const [existingMem] = await q(
    `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
    [group.id, user.id]
  );
  const alreadyMember = !!existingMem;
  if (!alreadyMember) {
    await q(
      `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
      [group.id, user.id]
    );
  }
  const [{ cnt }] = await q(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [group.id]);
  const role = group.owner_id === user.id ? "owner" : "member";
  return json(200, { already_member: alreadyMember, group: { ...group, role, member_count: cnt, has_locked_history: !!group.has_locked_history } }, "no-store");
}
async function updateGroupRules(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id, name, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u4EE5\u4FEE\u6539\u623F\u95F4\u89C4\u5219");
  const [{ has_history }] = await q(
    `SELECT EXISTS (SELECT 1 FROM public.lineups WHERE group_id = $1 AND locked = true) AS has_history`,
    [id]
  );
  const body = parseBody(req);
  const changingScoringOrCap = body.salary_cap !== void 0 && Number(body.salary_cap) !== Number(g.salary_cap) || body.rules !== void 0 && JSON.stringify(body.rules) !== JSON.stringify(g.rules || {});
  if (has_history && changingScoringOrCap) {
    return err(409, "rules_locked", "\u8BE5\u623F\u95F4\u5DF2\u6709\u53C2\u8D5B\u8BB0\u5F55\uFF0C\u65E0\u6CD5\u4FEE\u6539\u89C4\u5219\u6216\u85AA\u8D44\u5E3D\uFF0C\u8BF7\u4F7F\u7528\u65B0\u89C4\u5219\u521B\u5EFA\u623F\u95F4");
  }
  const nextName = body.name ? String(body.name).trim().slice(0, 40) : g.name;
  const nextCap = body.salary_cap ? Math.min(3e8, Math.max(1e8, Number(body.salary_cap))) : g.salary_cap;
  const nextRules = body.rules && typeof body.rules === "object" ? body.rules : g.rules;
  const [updated] = await q(
    `UPDATE public.groups SET name = $2, salary_cap = $3, rules = $4::jsonb WHERE id = $1
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [id, nextName, nextCap, JSON.stringify(nextRules)]
  );
  return json(200, { group: { ...updated, role: "owner", has_locked_history: !!has_history } }, "no-store");
}
async function leaveGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id === user.id) {
    const others = await q(
      `SELECT user_id FROM public.group_members WHERE group_id = $1 AND user_id <> $2::uuid ORDER BY joined_at ASC LIMIT 1`,
      [id, user.id]
    );
    if (others.length > 0) {
      const nextOwnerId = others[0].user_id;
      await q(`UPDATE public.groups SET owner_id = $2::uuid WHERE id = $1`, [id, nextOwnerId]);
      await q(`UPDATE public.group_members SET role = 'owner' WHERE group_id = $1 AND user_id = $2::uuid`, [id, nextOwnerId]);
      await q(`DELETE FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [id, user.id]);
      return json(200, { ok: true, transferred_to: nextOwnerId, deleted: false }, "no-store");
    }
    await q(`DELETE FROM public.groups WHERE id = $1`, [id]);
    return json(200, { ok: true, deleted: true }, "no-store");
  }
  await q(`DELETE FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [id, user.id]);
  return json(200, { ok: true, deleted: false }, "no-store");
}
async function deleteGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u4EE5\u89E3\u6563\u623F\u95F4");
  await q(`DELETE FROM public.groups WHERE id = $1`, [id]);
  return json(200, { ok: true, deleted: true }, "no-store");
}
async function inviteFriendToGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, name, invite_code, owner_id, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u76F4\u63A5\u9080\u8BF7\u597D\u53CB\u8FDB\u623F");
  const body = parseBody(req);
  const friendUserId = String(body.friend_user_id || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(friendUserId)) return err(400, "bad_friend_id", "\u65E0\u6548\u7684\u597D\u53CB ID");
  const [rel] = await q(
    `SELECT id FROM public.friendships
     WHERE status = 'accepted'
       AND ((requester_id = $1::uuid AND addressee_id = $2::uuid)
         OR (requester_id = $2::uuid AND addressee_id = $1::uuid))`,
    [user.id, friendUserId]
  );
  if (!rel) return err(403, "not_friends", "\u53CC\u65B9\u5C1A\u672A\u6210\u4E3A\u597D\u53CB\uFF0C\u8BF7\u5148\u901A\u8FC7\u597D\u53CB\u7801\u6DFB\u52A0\u5E76\u63A5\u53D7\u597D\u53CB");
  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
    [g.id, friendUserId]
  );
  const [{ cnt }] = await q(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [g.id]);
  return json(200, { ok: true, group: { ...g, role: "owner", member_count: cnt } }, "no-store");
}
async function getFriends(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const rows = await q(`
    SELECT f.id, f.requester_id, f.addressee_id, f.status, f.created_at, f.updated_at,
      ru.nickname AS req_nickname, ru.avatar_url AS req_avatar, ru.friend_code AS req_code,
      au.nickname AS addr_nickname, au.avatar_url AS addr_avatar, au.friend_code AS addr_code
    FROM public.friendships f
    JOIN public.users ru ON ru.id = f.requester_id
    JOIN public.users au ON au.id = f.addressee_id
    WHERE f.requester_id = $1::uuid OR f.addressee_id = $1::uuid
    ORDER BY f.updated_at DESC
  `, [user.id]);
  const friends = [];
  const incoming_requests = [];
  const outgoing_requests = [];
  for (const r of rows) {
    const isReq = r.requester_id === user.id;
    const other = isReq ? { user_id: r.addressee_id, nickname: r.addr_nickname, avatar_url: r.addr_avatar, friend_code: r.addr_code } : { user_id: r.requester_id, nickname: r.req_nickname, avatar_url: r.req_avatar, friend_code: r.req_code };
    if (r.status === "accepted") {
      friends.push({ friendship_id: Number(r.id), ...other, since: r.updated_at });
    } else if (r.status === "pending") {
      if (isReq) outgoing_requests.push({ friendship_id: Number(r.id), ...other, created_at: r.created_at });
      else incoming_requests.push({ friendship_id: Number(r.id), ...other, created_at: r.created_at });
    }
  }
  return json(200, {
    my_friend_code: user.friend_code,
    friends,
    incoming_requests,
    outgoing_requests
  }, "no-store");
}
async function requestFriend(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.friend_code || "").trim().replace(/^#/, "").toUpperCase();
  if (!code) return err(400, "bad_code", "\u8BF7\u8F93\u5165\u597D\u53CB\u7801");
  const [target] = await q(`SELECT id, nickname, avatar_url, friend_code FROM public.users WHERE upper(friend_code) = $1`, [code]);
  if (!target) return err(404, "not_found", `\u672A\u627E\u5230\u597D\u53CB\u7801\u4E3A ${code} \u7684\u7528\u6237`);
  if (target.id === user.id) return err(400, "self_request", "\u4E0D\u80FD\u6DFB\u52A0\u81EA\u5DF1\u4E3A\u597D\u53CB");
  const [existing] = await q(
    `SELECT id, requester_id, addressee_id, status FROM public.friendships
     WHERE (requester_id = $1::uuid AND addressee_id = $2::uuid)
        OR (requester_id = $2::uuid AND addressee_id = $1::uuid)`,
    [user.id, target.id]
  );
  if (existing) {
    if (existing.status === "accepted") return err(409, "already_friends", "\u4F60\u4EEC\u5DF2\u7ECF\u662F\u597D\u53CB\u4E86");
    if (existing.status === "pending") {
      if (existing.addressee_id === user.id) {
        const [acc] = await q(`UPDATE public.friendships SET status = 'accepted' WHERE id = $1 RETURNING id, status`, [existing.id]);
        return json(200, { ok: true, friendship: acc, auto_accepted: true, target }, "no-store");
      }
      return err(409, "already_pending", "\u5DF2\u53D1\u9001\u8FC7\u597D\u53CB\u8BF7\u6C42\uFF0C\u7B49\u5F85\u5BF9\u65B9\u786E\u8BA4");
    }
    const [reopened] = await q(
      `UPDATE public.friendships SET requester_id = $2::uuid, addressee_id = $3::uuid, status = 'pending' WHERE id = $1 RETURNING id, status`,
      [existing.id, user.id, target.id]
    );
    return json(200, { ok: true, friendship: reopened, target }, "no-store");
  }
  const [created] = await q(
    `INSERT INTO public.friendships (requester_id, addressee_id, status) VALUES ($1::uuid, $2::uuid, 'pending') RETURNING id, status`,
    [user.id, target.id]
  );
  return json(200, { ok: true, friendship: created, target }, "no-store");
}
async function respondFriend(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid friendship id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const action = body.action === "accept" ? "accepted" : body.action === "decline" ? "declined" : "";
  if (!action) return err(400, "bad_action", "action \u5FC5\u987B\u4E3A accept \u6216 decline");
  const [f] = await q(`SELECT id, requester_id, addressee_id, status FROM public.friendships WHERE id = $1`, [id]);
  if (!f) return err(404, "not_found", "\u597D\u53CB\u8BF7\u6C42\u4E0D\u5B58\u5728");
  if (f.addressee_id !== user.id) return err(403, "forbidden", "\u4EC5\u88AB\u8BF7\u6C42\u4EBA\u53EF\u5904\u7406\u8BE5\u597D\u53CB\u8BF7\u6C42");
  if (f.status !== "pending") return err(400, "not_pending", "\u8BE5\u597D\u53CB\u8BF7\u6C42\u5DF2\u5904\u7406");
  const [updated] = await q(`UPDATE public.friendships SET status = $2 WHERE id = $1 RETURNING id, requester_id, addressee_id, status, updated_at`, [id, action]);
  return json(200, { ok: true, friendship: updated }, "no-store");
}
async function getHistory(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const unsettled = await q(
    `SELECT DISTINCT l.game_date::text AS game_date, l.group_id
     FROM public.lineups l
     LEFT JOIN public.lineup_results r ON r.lineup_id = l.id
     WHERE l.user_id = $1::uuid AND l.locked = true AND (r.id IS NULL OR r.status <> 'final')
     ORDER BY l.game_date::text DESC
     LIMIT 20`,
    [user.id]
  );
  for (const row of unsettled) {
    await settleLineups(q, {
      date: row.game_date,
      groupId: row.group_id != null ? Number(row.group_id) : null,
      soloUserId: row.group_id == null ? user.id : null
    });
  }
  const rows = await q(`
    SELECT r.id, r.lineup_id, r.game_date::text AS date, r.group_id,
      COALESCE(g.name, r.group_name) AS group_name,
      r.status, r.score, r.rank, r.total_entries, r.slots_snapshot, r.settled_at, r.updated_at,
      l.total_salary, l.locked,
      (SELECT MIN(gm.start_time) FROM public.games gm WHERE gm.game_date = r.game_date) AS first_tipoff
    FROM public.lineup_results r
    JOIN public.lineups l ON l.id = r.lineup_id
    LEFT JOIN public.groups g ON g.id = r.group_id
    WHERE r.user_id = $1::uuid
    ORDER BY r.game_date DESC, r.id DESC
    LIMIT 60
  `, [user.id]);
  const records = rows.map((r) => ({
    id: Number(r.id),
    lineup_id: Number(r.lineup_id),
    date: r.date,
    first_tipoff: r.first_tipoff ?? null,
    mode: r.group_id ? "room" : "solo",
    group_id: r.group_id ? Number(r.group_id) : null,
    group_name: r.group_id ? r.group_name || "\u597D\u53CB\u623F\u95F4" : "\u4E2A\u4EBA\u5355\u6392",
    status: r.status,
    is_final: r.status === "final",
    score: Number(r.score) || 0,
    rank: r.status === "final" && r.rank != null ? Number(r.rank) : null,
    total_entries: Number(r.total_entries) || 1,
    total_salary: Number(r.total_salary) || 0,
    locked: !!r.locked,
    settled_at: r.settled_at ?? null,
    slots: r.slots_snapshot || {}
  }));
  const settled = records.filter((x) => x.is_final);
  const avgScore = settled.length ? Math.round(settled.reduce((s, x) => s + x.score, 0) / settled.length * 10) / 10 : 0;
  const bestScore = settled.length ? Math.max(...settled.map((x) => x.score)) : 0;
  const wins = settled.filter((x) => x.mode === "room" && x.rank === 1).length;
  return json(200, {
    summary: {
      total_games: records.length,
      settled_games: settled.length,
      avg_score: avgScore,
      best_score: bestScore,
      wins
    },
    records
  }, "no-store");
}
async function getLineup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;
  if (groupId) {
    const [mem] = await q(
      `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
      [groupId, user.id]
    );
    if (!mem) return err(403, "not_member", "\u4F60\u5DF2\u4E0D\u518D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
  }
  const [row] = groupId ? await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId]) : await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);
  if (!row) return json(200, { date, group_id: groupId, locked: false, total_salary: 0, slots: {} }, "no-store");
  const slotIds = extractSlotIds(row.slots);
  const pMap = await hydratePlayersByIds(Object.values(slotIds), await currentSeason());
  const hydrated = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k] && pMap.has(slotIds[k])) hydrated[k] = pMap.get(slotIds[k]);
  }
  return json(200, {
    id: row.id,
    date: row.game_date,
    group_id: row.group_id,
    locked: row.locked,
    total_salary: Number(row.total_salary) || 0,
    version: Number(row.version) || 1,
    updated_at: row.updated_at ?? null,
    slots: hydrated
  }, "no-store");
}
async function saveLineup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const date = isDate(body.date) ? body.date : etToday();
  const groupId = isId(String(body.group_id || "")) ? Number(body.group_id) : null;
  const locked = !!body.locked;
  let salaryCap = DEFAULT_SALARY_CAP;
  if (groupId) {
    const [gm] = await q(
      `SELECT g.salary_cap FROM public.groups g JOIN public.group_members m ON m.group_id = g.id WHERE g.id = $1 AND m.user_id = $2::uuid`,
      [groupId, user.id]
    );
    if (!gm) return err(403, "not_member", "\u4F60\u8FD8\u4E0D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
    salaryCap = Number(gm.salary_cap) || DEFAULT_SALARY_CAP;
  }
  const slotIds = extractSlotIds(body.slots);
  const pidList = Object.values(slotIds);
  if (new Set(pidList).size !== pidList.length) return err(400, "duplicate_player", "\u540C\u4E00\u540D\u7403\u5458\u4E0D\u80FD\u91CD\u590D\u4E0A\u9635");
  if (locked && pidList.length < 5) return err(400, "incomplete_lineup", `\u8BF7\u5148\u9009\u6EE1 5 \u540D\u7403\u5458 (${pidList.length}/5)`);
  const pRows = pidList.length ? await q(`SELECT id, salary, team_id, position, pos_group, name, name_zh FROM public.players WHERE id = ANY($1::bigint[])`, [pidList]) : [];
  if (pRows.length !== pidList.length) return err(400, "invalid_player", "\u9635\u5BB9\u5305\u542B\u4E0D\u5B58\u5728\u7684\u7403\u5458");
  const pById = new Map(pRows.map((p) => [Number(p.id), p]));
  const totalSalary = pidList.reduce((sum, pid) => sum + (Number(pById.get(pid)?.salary) || 0), 0);
  if (locked && totalSalary > salaryCap) {
    const diffM = ((totalSalary - salaryCap) / 1e6).toFixed(2);
    return err(400, "over_cap", `\u9635\u5BB9\u603B\u85AA\u8D44\u8D85\u51FA\u4E0A\u9650 $${diffM}M\uFF08\u4E0A\u9650 $${(salaryCap / 1e6).toFixed(1)}M\uFF09`);
  }
  const slotBase = { C: "C", F1: "F", F2: "F", G1: "G", G2: "G" };
  for (const k of LINEUP_SLOT_KEYS) {
    const pid = slotIds[k];
    if (!pid) continue;
    const pl = pById.get(pid);
    const posStr = String(pl?.position || "").toUpperCase();
    const grpStr = String(pl?.pos_group || "").toUpperCase();
    const base = slotBase[k];
    if ((posStr || grpStr) && !posStr.includes(base) && grpStr !== base) {
      return err(400, "wrong_position", `${pl?.name_zh || pl?.name || pid} (${pl?.position || grpStr}) \u4E0D\u80FD\u653E\u5165 ${k} \u69FD\u4F4D`);
    }
  }
  const [existing] = groupId ? await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId]) : await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);
  const oldIds = extractSlotIds(existing?.slots);
  const changedPids = /* @__PURE__ */ new Set();
  for (const k of LINEUP_SLOT_KEYS) {
    if (oldIds[k] !== slotIds[k]) {
      if (oldIds[k]) changedPids.add(oldIds[k]);
      if (slotIds[k]) changedPids.add(slotIds[k]);
    }
  }
  if (existing?.locked === true && locked === true && changedPids.size === 0) {
    return json(200, {
      ok: true,
      idempotent: true,
      lineup: {
        id: existing.id,
        game_date: existing.game_date,
        group_id: existing.group_id,
        total_salary: Number(existing.total_salary) || totalSalary,
        locked: true,
        version: Number(existing.version) || 1
      }
    }, "no-store");
  }
  const pidsToCheckTipOff = new Set(changedPids);
  if (locked) {
    for (const pid of pidList) pidsToCheckTipOff.add(pid);
  }
  if (existing?.locked) {
    for (const pid of Object.values(oldIds)) if (pid) pidsToCheckTipOff.add(pid);
  }
  if (pidsToCheckTipOff.size > 0) {
    const started = await q(`
      SELECT p.id, p.name_zh, p.name, g.state, g.status, g.start_time
      FROM public.players p
      JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
      WHERE p.id = ANY($1::bigint[])
        AND (g.state <> 'pre' OR g.status IN ('postponed', 'canceled') OR (g.start_time IS NOT NULL AND g.start_time <= now()))
      LIMIT 1
    `, [Array.from(pidsToCheckTipOff), date]);
    if (started.length > 0) {
      const sp = started[0];
      const isCancelled = sp.status === "postponed" || sp.status === "canceled";
      return err(
        400,
        isCancelled ? "game_canceled" : "game_started",
        isCancelled ? `${sp.name_zh || sp.name} \u7684\u6BD4\u8D5B\u5DF2\u5EF6\u671F\u6216\u53D6\u6D88\uFF0C\u65E0\u6CD5\u9501\u5B9A\u8BE5\u9635\u5BB9` : `${sp.name_zh || sp.name} \u7684\u6BD4\u8D5B\u5DF2\u5F00\u59CB\u6216\u7ED3\u675F\uFF0C\u65E0\u6CD5\u4FEE\u6539\u6216\u9501\u5B9A\u8BE5\u9635\u5BB9`
      );
    }
  }
  const storedSlots = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k]) storedSlots[k] = { player_id: slotIds[k], salary: Number(pById.get(slotIds[k])?.salary) || 0 };
  }
  const [saved] = await q(`
    INSERT INTO public.lineups (user_id, game_date, group_id, slots, total_salary, locked)
    VALUES ($1::uuid, $2::date, $3, $4::jsonb, $5, $6)
    ON CONFLICT (user_id, game_date, group_id)
    DO UPDATE SET slots = EXCLUDED.slots, total_salary = EXCLUDED.total_salary, locked = EXCLUDED.locked, version = public.lineups.version + 1
    RETURNING id, game_date, group_id, total_salary, locked, version
  `, [user.id, date, groupId, JSON.stringify(storedSlots), totalSalary, locked]);
  return json(200, { ok: true, lineup: saved }, "no-store");
}
async function getMatchups(req) {
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;
  const user = await getAuthUser(req);
  let group = null;
  if (groupId) {
    if (!user) return err(401, "unauthorized", "\u8BF7\u5148\u767B\u5F55\u540E\u67E5\u770B\u623F\u95F4\u6392\u540D");
    const [g] = await q(
      `SELECT id, name, invite_code, owner_id, salary_cap, rules,
         EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
       FROM public.groups WHERE id = $1`,
      [groupId]
    );
    if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
    const [mem] = await q(`SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [groupId, user.id]);
    if (!mem) return err(403, "not_member", "\u4EC5\u623F\u95F4\u6210\u5458\u53EF\u67E5\u770B\u8BE5\u623F\u95F4\u6392\u540D");
    group = { ...g, role: mem.role, has_locked_history: !!g.has_locked_history };
  }
  const lineupRows = groupId ? await q(`
        SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
        FROM public.lineups l
        JOIN public.users u ON u.id = l.user_id
        WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true
      `, [date, groupId]) : user ? await q(`
          SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
          FROM public.lineups l
          JOIN public.users u ON u.id = l.user_id
          WHERE l.game_date = $1::date AND l.user_id = $2::uuid AND l.group_id IS NULL AND l.locked = true
        `, [date, user.id]) : [];
  const allPlayerIds = /* @__PURE__ */ new Set();
  const parsedEntries = lineupRows.map((r) => {
    const slotIds = extractSlotIds(r.slots);
    Object.values(slotIds).forEach((pid) => pid && allPlayerIds.add(pid));
    return { ...r, slotIds };
  });
  let isPreview = false;
  if (parsedEntries.length === 0 && !groupId && req.query.slots) {
    const guestSlots = {};
    for (const part of String(req.query.slots).split(",")) {
      const [k, v] = part.split(":");
      if (LINEUP_SLOT_KEYS.includes(k) && isId(v)) {
        guestSlots[k] = Number(v);
        allPlayerIds.add(Number(v));
      }
    }
    if (Object.keys(guestSlots).length > 0) {
      isPreview = true;
      parsedEntries.push({
        user_id: user?.id || "guest",
        nickname: user?.nickname || "\u6211 (\u672C\u5730\u9884\u89C8)",
        avatar_url: user?.avatar_url || null,
        total_salary: 0,
        locked: false,
        slotIds: guestSlots
      });
    }
  }
  const pMap = await hydratePlayersByIds(Array.from(allPlayerIds), await currentSeason());
  const pidArray = Array.from(allPlayerIds);
  const realStatsRows = pidArray.length ? await q(`
        SELECT p.id AS player_id, p.team_id AS player_team_id,
          g.id AS game_id, g.state AS game_state, g.status AS game_status, g.status_zh, g.status_detail, g.period, g.clock, g.start_time,
          g.home_team_id, g.away_team_id, g.home_score, g.away_score,
          ${TEAM_BRIEF("ht")} AS home_team,
          ${TEAM_BRIEF("at")} AS away_team,
          g.meta->>'box_status' AS game_box_status,
          (SELECT count(*)::int FROM public.player_game_stats x WHERE x.game_id = g.id) AS game_stats_count,
          s.dnp, s.dnp_reason, s.minutes, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
          s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
        FROM public.players p
        LEFT JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
        LEFT JOIN public.teams ht ON ht.id = g.home_team_id
        LEFT JOIN public.teams at ON at.id = g.away_team_id
        LEFT JOIN public.player_game_stats s ON s.game_id = g.id AND s.player_id = p.id
        WHERE p.id = ANY($1::bigint[])
        ORDER BY (CASE g.state WHEN 'in' THEN 1 WHEN 'final' THEN 2 WHEN 'pre' THEN 3 ELSE 4 END) ASC, s.pts IS NOT NULL DESC, g.id ASC
      `, [pidArray, date]) : [];
  const boxByPlayer = /* @__PURE__ */ new Map();
  const readinessByPlayer = /* @__PURE__ */ new Map();
  for (const r of realStatsRows) {
    const pid = Number(r.player_id);
    if (readinessByPlayer.has(pid)) continue;
    const state = r.game_state || "none";
    const readiness = classifyGameReadiness(r);
    readinessByPlayer.set(pid, { gameId: r.game_id ? Number(r.game_id) : null, readiness });
    const isHome = r.home_team_id && Number(r.home_team_id) === Number(r.player_team_id);
    const opponent = r.game_id ? isHome ? r.away_team : r.home_team : null;
    const statusText = readiness === "missing_stats" ? "\u5F85\u7EDF\u8BA1" : state === "final" ? "\u5DF2\u5B8C\u8D5B" : state === "in" ? `${r.period ? `Q${r.period}` : "\u8FDB\u884C\u4E2D"} ${r.clock || ""}`.trim() : state === "pre" ? "\u672A\u5F00\u8D5B" : "\u672C\u65E5\u65E0\u8D5B";
    const hasStats = r.pts !== null || r.minutes !== null || r.dnp === true;
    boxByPlayer.set(Number(r.player_id), {
      game_id: r.game_id ? Number(r.game_id) : null,
      game_state: state,
      game_status: r.game_status || state,
      start_time: r.start_time ?? null,
      period: r.period ?? null,
      clock: r.clock ?? null,
      home_away: r.game_id ? isHome ? "home" : "away" : null,
      opponent,
      box_readiness: readiness,
      status: state === "in" ? "live" : state === "final" ? "final" : "pre",
      statusText,
      dnp: !!r.dnp,
      dnp_reason: r.dnp_reason ?? null,
      min: Number(r.minutes) || 0,
      pts: Number(r.pts) || 0,
      reb: Number(r.reb) || 0,
      oreb: Number(r.oreb) || 0,
      dreb: Number(r.dreb) || 0,
      ast: Number(r.ast) || 0,
      stl: Number(r.stl) || 0,
      blk: Number(r.blk) || 0,
      tov: Number(r.tov) || 0,
      pf: Number(r.pf) || 0,
      fgm: Number(r.fgm) || 0,
      fga: Number(r.fga) || 0,
      fg3m: Number(r.fg3m) || 0,
      fg3a: Number(r.fg3a) || 0,
      ftm: Number(r.ftm) || 0,
      fta: Number(r.fta) || 0,
      plus_minus: Number(r.plus_minus) || 0,
      fg: hasStats ? `${Number(r.fgm) || 0}/${Number(r.fga) || 0}` : "0/0",
      has_stats: hasStats
    });
  }
  const lockedEntries = parsedEntries.filter((e) => e.locked);
  const scopeBasis = lockedEntries.length > 0 ? lockedEntries : parsedEntries;
  const referencedGameReadiness = /* @__PURE__ */ new Map();
  for (const e of scopeBasis) {
    for (const pid of Object.values(e.slotIds)) {
      if (!pid) continue;
      const info = readinessByPlayer.get(Number(pid));
      if (info?.gameId) referencedGameReadiness.set(info.gameId, info.readiness);
    }
  }
  const settlement_status = scopeBasis.length > 0 ? computeSettlementStatus(Array.from(referencedGameReadiness.values()), date, etToday()) : "pending";
  const is_final = !isPreview && settlement_status === "final";
  const rules = group?.rules || {};
  const rawEntries = parsedEntries.map((e) => {
    let totalScore = 0;
    let liveCount = 0;
    let finalCount = 0;
    let missingStatsCount = 0;
    const agg = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
    const slotItems = {};
    for (const k of LINEUP_SLOT_KEYS) {
      const pid = e.slotIds[k];
      if (!pid || !pMap.has(pid)) continue;
      const player = pMap.get(pid);
      const box = boxByPlayer.get(pid) || {
        game_state: "none",
        game_status: "none",
        start_time: null,
        opponent: null,
        box_readiness: "none",
        status: "pre",
        statusText: "\u672C\u65E5\u65E0\u8D5B",
        dnp: false,
        min: 0,
        pts: 0,
        reb: 0,
        ast: 0,
        stl: 0,
        blk: 0,
        tov: 0,
        fg3m: 0,
        fg: "0/0",
        has_stats: false
      };
      if (box.game_state === "in") liveCount++;
      if (box.game_state === "final") finalCount++;
      if (box.box_readiness === "missing_stats") missingStatsCount++;
      const score = calcPlayerFantasy(box, rules);
      totalScore += score.total;
      agg.pts += box.pts;
      agg.reb += box.reb;
      agg.ast += box.ast;
      agg.stl += box.stl;
      agg.blk += box.blk;
      agg.tov += box.tov;
      slotItems[k] = { player, box, score };
    }
    const computedSalary = Number(e.total_salary) || Object.values(e.slotIds).reduce((s, pid) => s + (Number(pMap.get(pid)?.salary) || 0), 0);
    return {
      user_id: e.user_id,
      nickname: e.nickname,
      avatar_url: e.avatar_url,
      is_me: user ? e.user_id === user.id : e.user_id === "guest",
      locked: e.locked,
      salary: computedSalary,
      live_count: liveCount,
      final_count: finalCount,
      missing_stats_count: missingStatsCount,
      score: Math.round(totalScore * 10) / 10,
      agg,
      slot_items: slotItems
    };
  }).sort((a, b) => b.score - a.score);
  const ranked = assignCompetitionRanks(rawEntries).map(({ rank, ...rest }) => ({
    ...rest,
    provisional_rank: groupId ? rank : null,
    rank: is_final && groupId ? rank : is_final ? 1 : null
  }));
  if (user && lockedEntries.length > 0) {
    try {
      await settleLineups(q, { date, groupId, soloUserId: groupId ? null : user.id });
    } catch (e) {
      console.warn("[matchups] settleLineups skipped:", e?.message || e);
    }
  }
  const members = groupId ? (await q(`
        SELECT gm.user_id, gm.role, u.nickname, u.avatar_url
        FROM public.group_members gm
        JOIN public.users u ON u.id = gm.user_id
        WHERE gm.group_id = $1
        ORDER BY gm.joined_at ASC
      `, [groupId])).map((m) => ({
    user_id: m.user_id,
    nickname: m.nickname,
    avatar_url: m.avatar_url,
    role: m.role,
    has_lineup: ranked.some((e) => e.user_id === m.user_id && e.locked)
  })) : [];
  const [slateMeta] = await q(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date]
  );
  return json(200, {
    date,
    first_tipoff: slateMeta?.first_tipoff ?? null,
    group,
    salary_cap: group ? Number(group.salary_cap) : DEFAULT_SALARY_CAP,
    rules: group?.rules || null,
    settlement_status,
    is_final,
    is_preview: isPreview,
    total_locked: lockedEntries.length,
    checked_at: (/* @__PURE__ */ new Date()).toISOString(),
    members,
    entries: ranked
  }, "no-store");
}
async function route(req) {
  if (req.method === "OPTIONS") return { status: 204, headers: CORS, body: "" };
  const p = req.path.replace(/\/+$/, "") || "/";
  try {
    if (p === "/api/v1/health") return json(200, { ok: true, db: "ok", time: (/* @__PURE__ */ new Date()).toISOString() }, "no-store");
    if (p === "/api/v1/meta") return await meta();
    if (p === "/api/v1/cron/sync") return await cronSync(req);
    if (p === "/api/v1/admin/sync-status") return await adminSyncStatus(req);
    if (p === "/api/v1/admin/sync" && req.method === "POST") return await adminSync(req);
    if (p === "/api/v1/auth/wechat" && req.method === "POST") return await wechatLogin(req);
    if (p === "/api/v1/me" && req.method === "PUT") return await updateMe(req);
    if (p === "/api/v1/me" && req.method === "DELETE") return await deleteMe(req);
    if (p === "/api/v1/me") return await getMe(req);
    if (p === "/api/v1/friends" && req.method === "GET") return await getFriends(req);
    if (p === "/api/v1/friends/request" && req.method === "POST") return await requestFriend(req);
    let m = /^\/api\/v1\/friends\/([^/]+)\/respond$/.exec(p);
    if (m && req.method === "POST") return await respondFriend(req, m[1]);
    if (p === "/api/v1/history" && req.method === "GET") return await getHistory(req);
    if (p === "/api/v1/groups" && req.method === "POST") return await createGroup(req);
    if (p === "/api/v1/groups/join" && req.method === "POST") return await joinGroup(req);
    m = /^\/api\/v1\/groups\/([^/]+)\/rules$/.exec(p);
    if (m && req.method === "PUT") return await updateGroupRules(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)\/leave$/.exec(p);
    if (m && req.method === "POST") return await leaveGroup(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)$/.exec(p);
    if (m && req.method === "GET") return await getGroupDetail(req, m[1]);
    if (m && req.method === "DELETE") return await deleteGroup(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)\/invite-friend$/.exec(p);
    if (m && req.method === "POST") return await inviteFriendToGroup(req, m[1]);
    if (p === "/api/v1/lineups" && req.method === "GET") return await getLineup(req);
    if (p === "/api/v1/lineups" && req.method === "PUT") return await saveLineup(req);
    if (p === "/api/v1/matchups") return await getMatchups(req);
    if (p === "/api/v1/teams") return await teams(req);
    if (p === "/api/v1/standings") return await standings(req);
    if (p === "/api/v1/stats/teams") return await teamStats(req);
    if (p === "/api/v1/players") return await players(req);
    if (p === "/api/v1/leaders" || p === "/api/v1/stats/players") return await leaders(req);
    if (p === "/api/v1/games") return await games(req);
    if (p === "/api/v1/injuries") return await injuries();
    m = /^\/api\/v1\/teams\/([^/]+)$/.exec(p);
    if (m) return await teamDetail(req, m[1]);
    m = /^\/api\/v1\/players\/([^/]+)\/gamelog$/.exec(p);
    if (m) return await playerGamelog(req, m[1]);
    m = /^\/api\/v1\/players\/([^/]+)$/.exec(p);
    if (m) return await playerDetail(req, m[1]);
    m = /^\/api\/v1\/games\/([^/]+)\/plays$/.exec(p);
    if (m) return await gamePlays(req, m[1]);
    m = /^\/api\/v1\/games\/([^/]+)$/.exec(p);
    if (m) return await gameDetail(req, m[1]);
    return err(404, "not_found", `unknown endpoint: ${p}`);
  } catch (e) {
    console.error("[api error]", p, e);
    return err(500, "internal_error", String(e?.message || e));
  }
}

// api/cloudbase.ts
var DEFAULT_SUPABASE_URL = "https://mskiqxypbmgcgxhziqjh.supabase.co";
var ALLOWED_METHODS = /* @__PURE__ */ new Set(["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"]);
var ALLOWED_AUTH_PATHS = ["/auth/v1/token", "/auth/v1/signup"];
function forwardHttps(fullUrl, method, headers, bodyObj) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new import_node_url.URL(fullUrl);
    } catch {
      return resolve({ status: 400, body: { error: { code: "bad_url", message: "invalid upstream url" } } });
    }
    const payload = bodyObj !== void 0 && bodyObj !== null && method !== "GET" ? typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj) : null;
    const reqHeaders = { ...headers };
    if (payload && !reqHeaders["content-type"] && !reqHeaders["Content-Type"]) {
      reqHeaders["content-type"] = "application/json";
    }
    if (payload) {
      reqHeaders["content-length"] = Buffer.byteLength(payload);
    }
    const req = import_node_https.default.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method,
        headers: reqHeaders,
        timeout: 15e3
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (c) => {
          raw += c;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode || 200, body: raw ? JSON.parse(raw) : {} });
          } catch {
            resolve({
              status: res.statusCode || 502,
              body: { error: { code: "bad_upstream", message: raw.slice(0, 200) || "invalid JSON" } }
            });
          }
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ status: 504, body: { error: { code: "timeout", message: "upstream request timed out" } } });
    });
    req.on("error", (e) => {
      const msg = e?.message || e?.code || (Array.isArray(e?.errors) ? e.errors.map((x) => x?.message || x?.code).join("; ") : String(e));
      resolve({ status: 502, body: { error: { code: "upstream", message: msg } } });
    });
    if (payload) req.write(payload);
    req.end();
  });
}
async function main(event = {}) {
  const target = String(event.target || "api");
  const method = String(event.method || "GET").toUpperCase();
  const rawPath = String(event.path || "");
  if (!ALLOWED_METHODS.has(method)) {
    return { status: 405, body: { error: { code: "bad_method", message: "method not allowed" } } };
  }
  if (target === "auth") {
    if (method !== "POST" || !ALLOWED_AUTH_PATHS.some((p) => rawPath.startsWith(p))) {
      return { status: 400, body: { error: { code: "bad_auth_path", message: "unsupported auth path" } } };
    }
    const base = (process.env.SUPABASE_URL || process.env.TARO_APP_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
    const headers2 = { "content-type": "application/json" };
    const apiKey = process.env.SUPABASE_ANON_KEY || process.env.TARO_APP_SUPABASE_ANON_KEY || event.headers?.apikey || "";
    if (apiKey) headers2.apikey = apiKey;
    return forwardHttps(base + rawPath, "POST", headers2, event.body);
  }
  if (!rawPath.startsWith("/api/v1/")) {
    return { status: 400, body: { error: { code: "bad_path", message: "path must start with /api/v1/" } } };
  }
  const parsed = new import_node_url.URL(rawPath, "http://localhost");
  const query2 = {};
  parsed.searchParams.forEach((v, k) => {
    query2[k] = v;
  });
  const headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) {
    if (v !== void 0) headers[k.toLowerCase()] = String(v);
  }
  const body = method === "GET" || method === "HEAD" || method === "OPTIONS" || event.body === void 0 || event.body === null ? void 0 : typeof event.body === "string" ? event.body : JSON.stringify(event.body);
  const res = await route({ method, path: parsed.pathname, query: query2, headers, body });
  let parsedBody = {};
  if (res.body) {
    try {
      parsedBody = JSON.parse(res.body);
    } catch {
      parsedBody = res.body;
    }
  }
  return { status: res.status, body: parsedBody };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  main
});
