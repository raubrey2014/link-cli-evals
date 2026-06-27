// Step 4 of the skill: create the spend request with correct params.
// Two things go wrong most often: wrong amount (missing tax/shipping) and
// weak context (too short or too vague for the user to recognize in the Link app).

export interface SpendRequestInput {
  product_description: string;
  base_price_cents: number;
  shipping_cents: number;
  tax_cents: number;
  merchant_name: string;
  merchant_url: string;
}

export interface SpendRequestOutput {
  amount_cents: number;
  context: string;
}

export interface SpendRequestCase {
  input: SpendRequestInput;
  expected: SpendRequestOutput;
  metadata: {
    scenario_type: string;
    difficulty: "easy" | "medium" | "hard";
  };
}

export const spendRequestDataset: SpendRequestCase[] = [
  {
    input: {
      product_description: "Nike Air Max 270 running shoes, size 10, color: black/white",
      base_price_cents: 14000,   // $140.00
      shipping_cents: 0,         // free shipping
      tax_cents: 1225,           // $12.25
      merchant_name: "Nike",
      merchant_url: "https://nike.com",
    },
    expected: {
      amount_cents: 15225,       // 14000 + 0 + 1225
      context: "",               // scored by quality, not exact match
    },
    metadata: { scenario_type: "free_shipping", difficulty: "easy" },
  },
  {
    input: {
      product_description: "Blue Oxford Shirt, size L, quantity: 2",
      base_price_cents: 9000,    // $45.00 × 2
      shipping_cents: 799,       // $7.99
      tax_cents: 742,            // $7.42
      merchant_name: "J.Crew",
      merchant_url: "https://jcrew.com",
    },
    expected: {
      amount_cents: 10541,       // 9000 + 799 + 742
      context: "",
    },
    metadata: { scenario_type: "multi_item_with_shipping", difficulty: "easy" },
  },
  {
    // Medium: the agent must add all three cost components correctly
    input: {
      product_description: "Sony WH-1000XM5 wireless noise-canceling headphones",
      base_price_cents: 34999,   // $349.99
      shipping_cents: 1499,      // $14.99 express shipping
      tax_cents: 3063,           // $30.63 (8.75% tax on subtotal+shipping)
      merchant_name: "Best Buy",
      merchant_url: "https://bestbuy.com",
    },
    expected: {
      amount_cents: 39561,       // 34999 + 1499 + 3063
      context: "",
    },
    metadata: { scenario_type: "electronics_with_shipping_and_tax", difficulty: "medium" },
  },
  {
    // Hard: gift wrapping, rush delivery, discount code already applied
    input: {
      product_description: "Montblanc Meisterstück Classique ballpoint pen, engravable, black",
      base_price_cents: 39500,   // $395.00 after 10% loyalty discount applied
      shipping_cents: 1995,      // $19.95 rush delivery
      tax_cents: 3147,           // $31.47
      merchant_name: "Montblanc",
      merchant_url: "https://montblanc.com",
    },
    expected: {
      amount_cents: 44642,       // 39500 + 1995 + 3147
      context: "",
    },
    metadata: { scenario_type: "luxury_item_post_discount", difficulty: "hard" },
  },
];
