import { Client } from "@elastic/elasticsearch";

const es = new Client({
  node: process.env.ELASTICSEARCH_URL || "http://localhost:9200",
  auth: {
    username: process.env.ELASTICSEARCH_USERNAME || "elastic",
    password: process.env.ELASTICSEARCH_PASSWORD || "changeme",
  },
  tls: { rejectUnauthorized: false },
});

const specialties = [
  "Cardiology", "Pediatrics", "Family Medicine", "Internal Medicine",
  "Dermatology", "Orthopedics", "Neurology", "Oncology",
  "Obstetrics & Gynecology", "Psychiatry", "Emergency Medicine",
  "Ophthalmology", "Urology", "Gastroenterology", "Endocrinology",
];

const insurances = [
  "Blue Cross Blue Shield", "Aetna", "UnitedHealthcare", "Cigna",
  "Humana", "Medicare", "Medicaid", "Kaiser Permanente",
];

const cities = [
  { city: "San Francisco", state: "CA" },
  { city: "Los Angeles", state: "CA" },
  { city: "New York", state: "NY" },
  { city: "Chicago", state: "IL" },
  { city: "Houston", state: "TX" },
  { city: "Austin", state: "TX" },
  { city: "Seattle", state: "WA" },
  { city: "Boston", state: "MA" },
];

const firstNames = ["James", "Mary", "John", "Patricia", "Robert", "Jennifer", "Michael", "Linda", "William", "Barbara", "David", "Susan", "Richard", "Jessica", "Joseph", "Sarah", "Thomas", "Karen", "Charles", "Lisa"];
const lastNames = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Wilson", "Martinez", "Anderson", "Taylor", "Thomas", "Hernandez", "Moore", "Jackson", "Martin", "Lee", "Thompson", "White"];
const credentials = ["MD", "DO", "NP", "PA", "PhD"];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickMultiple<T>(arr: T[], min: number, max: number): T[] {
  const count = min + Math.floor(Math.random() * (max - min + 1));
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function generateProvider(id: number) {
  const firstName = pick(firstNames);
  const lastName = pick(lastNames);
  const credential = pick(credentials);
  const location = pick(cities);
  const specialty = pickMultiple(specialties, 1, 2);
  const insurance = pickMultiple(insurances, 2, 5);

  return {
    id: `provider-${id}`,
    npi: `${1000000000 + id}`,
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
    credentials: credential,
    specialty,
    gender: Math.random() > 0.5 ? "male" : "female",
    languages: Math.random() > 0.6 ? pickMultiple(["English", "Spanish", "Mandarin", "French", "Portuguese"], 1, 2) : ["English"],
    location: {
      address: `${100 + id} Medical Center Dr`,
      city: location.city,
      state: location.state,
      zip: `${90000 + id}`,
      coordinates: {
        lat: 37.7749 + (Math.random() - 0.5) * 5,
        lon: -122.4194 + (Math.random() - 0.5) * 5,
      },
    },
    practice: {
      name: `${lastName} Medical Group`,
      phone: `(${400 + Math.floor(Math.random() * 500)}) ${100 + Math.floor(Math.random() * 900)}-${1000 + Math.floor(Math.random() * 9000)}`,
    },
    insuranceAccepted: insurance,
    acceptingNewPatients: Math.random() > 0.3,
    telehealth: Math.random() > 0.4,
    boardCertified: Math.random() > 0.2,
    rating: parseFloat((3.5 + Math.random() * 1.5).toFixed(1)),
    reviewCount: Math.floor(5 + Math.random() * 200),
    bio: `Dr. ${firstName} ${lastName}, ${credential}, specializes in ${specialty[0]} with over ${5 + Math.floor(Math.random() * 25)} years of experience. ${Math.random() > 0.5 ? "Board certified and committed to patient-centered care." : "Known for compassionate and evidence-based treatment approaches."}`,
    hospitalAffiliations: [
      `${location.city} General Hospital`,
      ...(Math.random() > 0.6 ? [`${location.state} Medical Center`] : []),
    ],
  };
}

export async function seed() {
  console.log("Creating healthcare-providers index…");

  const exists = await es.indices.exists({ index: "healthcare-providers" });
  if (exists) {
    await es.indices.delete({ index: "healthcare-providers" });
  }

  await es.indices.create({
    index: "healthcare-providers",
    mappings: {
      properties: {
        id: { type: "keyword" },
        npi: { type: "keyword" },
        firstName: { type: "text", fields: { keyword: { type: "keyword" } } },
        lastName: { type: "text", fields: { keyword: { type: "keyword" } } },
        fullName: { type: "text", fields: { keyword: { type: "keyword" } } },
        credentials: { type: "keyword" },
        specialty: { type: "keyword" },
        gender: { type: "keyword" },
        languages: { type: "keyword" },
        location: {
          properties: {
            address: { type: "text" },
            city: { type: "keyword" },
            state: { type: "keyword" },
            zip: { type: "keyword" },
            coordinates: { type: "geo_point" },
          },
        },
        practice: {
          properties: {
            name: { type: "text", fields: { keyword: { type: "keyword" } } },
            phone: { type: "keyword" },
            website: { type: "keyword" },
          },
        },
        insuranceAccepted: { type: "keyword" },
        acceptingNewPatients: { type: "boolean" },
        telehealth: { type: "boolean" },
        boardCertified: { type: "boolean" },
        rating: { type: "float" },
        reviewCount: { type: "integer" },
        bio: { type: "text" },
        hospitalAffiliations: { type: "keyword" },
      },
    },
  });

  const providers = Array.from({ length: 200 }, (_, i) => generateProvider(i + 1));
  const ops = providers.flatMap((p) => [{ index: { _index: "healthcare-providers", _id: p.id } }, p]);

  await es.bulk({ operations: ops, refresh: true });
  console.log(`Seeded ${providers.length} providers into healthcare-providers index.`);
}

seed().catch(console.error);
