import test from "node:test";
import assert from "node:assert/strict";
import {
  extractOfficialImageUrl,
  isAllowedImageUrl
} from "../src/official-product-image.js";

test("official product image parser only accepts HTTPS manufacturer assets", () => {
  assert.equal(isAllowedImageUrl("https://download.intel.com/product.png", "intel.com"), true);
  assert.equal(isAllowedImageUrl("http://download.intel.com/product.png", "intel.com"), false);
  assert.equal(isAllowedImageUrl("https://images.example.com/product.png", "intel.com"), false);
  assert.equal(
    extractOfficialImageUrl(
      String.raw`{"murl":"https:\/\/images.example.com\/bad.png"}{"murl":"https:\/\/download.intel.com\/cpu.png"}`,
      "intel.com"
    ),
    "https://download.intel.com/cpu.png"
  );
});
