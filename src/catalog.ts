// Fixed reference data for the fake Kitebird Outfitters store.
// Everything here is invented; emails use the reserved example.com domain.

export type Category = "Footwear" | "Apparel" | "Accessories" | "Outdoor" | "Kids";

export interface ProductSpec {
  name: string;
  category: Category;
  price: number;
  season?: "winter" | "summer";
}

export const PRODUCTS: ProductSpec[] = [
  { name: "Trailrunner Pro", category: "Footwear", price: 129 },
  { name: "Trailrunner Lite", category: "Footwear", price: 99 },
  { name: "Cloudstep Runner", category: "Footwear", price: 115 },
  { name: "Cloudstep Walk", category: "Footwear", price: 89 },
  { name: "Harbor Canvas Sneaker", category: "Footwear", price: 65 },
  { name: "Harbor Leather Sneaker", category: "Footwear", price: 110 },
  { name: "Summit Hiking Boot", category: "Footwear", price: 159 },
  { name: "Summit Mid Hiker", category: "Footwear", price: 139 },
  { name: "Metro Slip-on", category: "Footwear", price: 59 },
  { name: "Metro Knit Sneaker", category: "Footwear", price: 79 },
  { name: "Ridge Trail Shoe", category: "Footwear", price: 119 },
  { name: "Drift Sandal", category: "Footwear", price: 45, season: "summer" },
  { name: "Pace Racing Flat", category: "Footwear", price: 135 },
  { name: "Pace Trainer", category: "Footwear", price: 105 },
  { name: "Coastal Boat Shoe", category: "Footwear", price: 85, season: "summer" },
  { name: "Alpine Winter Boot", category: "Footwear", price: 169, season: "winter" },

  { name: "Kite Windbreaker", category: "Apparel", price: 79 },
  { name: "Kite Rain Shell", category: "Apparel", price: 129 },
  { name: "Coastal Fleece", category: "Apparel", price: 69, season: "winter" },
  { name: "Coastal Hoodie", category: "Apparel", price: 59 },
  { name: "Urban Tee", category: "Apparel", price: 24 },
  { name: "Urban Long-sleeve Tee", category: "Apparel", price: 32 },
  { name: "Alpine Puffer Jacket", category: "Apparel", price: 149, season: "winter" },
  { name: "Alpine Down Vest", category: "Apparel", price: 99, season: "winter" },
  { name: "Breeze Running Shorts", category: "Apparel", price: 35, season: "summer" },
  { name: "Breeze Running Tee", category: "Apparel", price: 29, season: "summer" },
  { name: "Trail Joggers", category: "Apparel", price: 55 },
  { name: "Metro Chinos", category: "Apparel", price: 62 },
  { name: "Harbor Polo", category: "Apparel", price: 39, season: "summer" },
  { name: "Summit Softshell", category: "Apparel", price: 119 },
  { name: "Kite Track Jacket", category: "Apparel", price: 72 },
  { name: "Coastal Crew Sweater", category: "Apparel", price: 68, season: "winter" },
  { name: "Breeze Tank", category: "Apparel", price: 22, season: "summer" },
  { name: "Urban Overshirt", category: "Apparel", price: 74 },

  { name: "Kite Cap", category: "Accessories", price: 22, season: "summer" },
  { name: "Alpine Beanie", category: "Accessories", price: 19, season: "winter" },
  { name: "Metro Daypack 20L", category: "Accessories", price: 69 },
  { name: "Summit Pack 32L", category: "Accessories", price: 119 },
  { name: "Steel Water Bottle", category: "Accessories", price: 25 },
  { name: "Trail Socks 3-pack", category: "Accessories", price: 18 },
  { name: "Merino Socks 2-pack", category: "Accessories", price: 26, season: "winter" },
  { name: "Leather Belt", category: "Accessories", price: 35 },
  { name: "Polarized Sunglasses", category: "Accessories", price: 59, season: "summer" },
  { name: "Weekender Duffel", category: "Accessories", price: 89 },
  { name: "Phone Sling", category: "Accessories", price: 29 },
  { name: "Rain Cover", category: "Accessories", price: 15 },

  { name: "Carbon Trekking Poles", category: "Outdoor", price: 95 },
  { name: "Rechargeable Headlamp", category: "Outdoor", price: 39 },
  { name: "Enamel Camp Mug", category: "Outdoor", price: 16 },
  { name: "Dry Bag 20L", category: "Outdoor", price: 28, season: "summer" },
  { name: "Travel Hammock", category: "Outdoor", price: 49, season: "summer" },
  { name: "Compact 2P Tent", category: "Outdoor", price: 219, season: "summer" },
  { name: "Camp Chair", category: "Outdoor", price: 65, season: "summer" },
  { name: "First Aid Kit", category: "Outdoor", price: 32 },

  { name: "Kids Trail Runner", category: "Kids", price: 55 },
  { name: "Kids Hoodie", category: "Kids", price: 35 },
  { name: "Kids Rain Jacket", category: "Kids", price: 49 },
  { name: "Kids Cap", category: "Kids", price: 15, season: "summer" },
  { name: "Kids Sandal", category: "Kids", price: 29, season: "summer" },
  { name: "Kids Fleece", category: "Kids", price: 39, season: "winter" }
];

export const CATEGORY_WEIGHT: Record<Category, number> = {
  Footwear: 1.3,
  Apparel: 1.2,
  Accessories: 1.0,
  Outdoor: 0.6,
  Kids: 0.5
};

export const SKU_PREFIX: Record<Category, string> = {
  Footwear: "FTW",
  Apparel: "APP",
  Accessories: "ACC",
  Outdoor: "OUT",
  Kids: "KID"
};

export const FIRST_NAMES = [
  "Ayesha", "Omar", "Hira", "Bilal", "Sana", "Usman", "Zara", "Hamza", "Mariam", "Ali",
  "Fatima", "Daniyal", "Noor", "Saad", "Amna", "Imran", "Laila", "Faisal", "Yusuf", "Mehwish",
  "Emma", "Liam", "Olivia", "Noah", "Ava", "Ethan", "Sophia", "Lucas", "Mia", "James",
  "Isabella", "Benjamin", "Chloe", "Daniel", "Grace", "Henry", "Aisha", "Khalid", "Layla", "Tariq",
  "Huda", "Rashid", "Leila", "Karim", "Yasmin", "Samir", "Priya", "Arjun", "Ananya", "Rohan",
  "Mei", "Kenji", "Sofia", "Mateo", "Lucia", "Diego", "Elena", "Marco", "Nadia", "Victor"
];

export const LAST_NAMES = [
  "Khan", "Ahmed", "Malik", "Hussain", "Raza", "Qureshi", "Siddiqui", "Sheikh", "Butt", "Chaudhry",
  "Iqbal", "Farooq", "Javed", "Aziz", "Mirza", "Smith", "Johnson", "Brown", "Taylor", "Wilson",
  "Davies", "Evans", "Thomas", "Roberts", "Walker", "Wright", "Thompson", "White", "Hughes", "Green",
  "Al-Farsi", "Haddad", "Nasser", "Saleh", "Mansour", "Karimi", "Hassan", "Rahman", "Patel", "Sharma",
  "Gupta", "Nair", "Kapoor", "Chen", "Wong", "Tanaka", "Garcia", "Martinez", "Lopez", "Rossi",
  "Bianchi", "Novak", "Kowalski", "Silva", "Costa", "Dubois", "Martin", "Fischer", "Weber", "Kim"
];

// [city, ISO country code, relative weight]
export const CITIES: Array<[string, string, number]> = [
  ["Karachi", "PK", 14], ["Lahore", "PK", 10], ["Islamabad", "PK", 6],
  ["Dubai", "AE", 10], ["Abu Dhabi", "AE", 4], ["Riyadh", "SA", 5], ["Jeddah", "SA", 3], ["Doha", "QA", 3],
  ["London", "GB", 9], ["Manchester", "GB", 4], ["Toronto", "CA", 6], ["Vancouver", "CA", 3],
  ["New York", "US", 7], ["Austin", "US", 4], ["Chicago", "US", 3], ["Sydney", "AU", 4],
  ["Berlin", "DE", 3], ["Amsterdam", "NL", 2]
];

// Relative order volume by calendar month (1 = January).
export const MONTH_SEASONALITY: Record<number, number> = {
  1: 0.8, 2: 0.8, 3: 0.95, 4: 1.0, 5: 1.0, 6: 1.05,
  7: 1.1, 8: 1.05, 9: 0.95, 10: 1.05, 11: 1.6, 12: 1.9
};

export const CHANNELS: Array<[string, number]> = [["web", 60], ["instagram", 25], ["marketplace", 15]];
