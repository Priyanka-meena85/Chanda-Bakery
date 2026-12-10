import test from "node:test";
import assert from "node:assert/strict";
import { createAssistantReply } from "./bakery-assistant.js";

const products = [
  { id: "cake-1", name: "Hazelnut Truffle", halfPrice: 750, kiloPrice: 1500, featured: true },
  { id: "cake-2", name: "Dry Vanilla Nuts Tea Cake", halfPrice: null, kiloPrice: null, featured: false }
];

test("assistant answers prices from the supplied menu data", () => {
  const reply = createAssistantReply("How much is hazelnut truffle?", products);
  assert.match(reply.text, /₹750.*₹1,500/);
  assert.equal(reply.actions[0].productId, "cake-1");
});

test("assistant does not invent an unlisted dry-cake price or opening hours", () => {
  const cakeReply = createAssistantReply("Price for dry vanilla nuts tea cake?", products);
  const hoursReply = createAssistantReply("What time do you open?", products);
  assert.match(cakeReply.text, /don't have a confirmed price/i);
  assert.match(hoursReply.text, /don't have verified opening hours/i);
});

test("assistant gives the verified full bakery address and directions", () => {
  const reply = createAssistantReply("Where are you located?", products);
  assert.match(reply.text, /Dibiyapur, Uttar Pradesh 206244/);
  assert.match(reply.actions[0].href, /maps\/dir/);
});

test("assistant recommends budget cakes under 500 and points to live order tracking", () => {
  const withBudget = [
    ...products,
    { id: "cake-3", name: "Pineapple", halfPrice: 350, kiloPrice: 700, featured: false }
  ];
  const budgetReply = createAssistantReply("Any cakes under 500?", withBudget);
  assert.match(budgetReply.text, /Pineapple.*₹350/);
  assert.equal(budgetReply.actions[0].productId, "cake-3");

  const trackReply = createAssistantReply("How do I track my order?", withBudget);
  assert.equal(trackReply.actions[0].kind, "track");
});
