import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { generateSalt, hashPasswordWithSalt, PRESEEDED_NMR_DEPARTMENTS } from "./src/lib/nmr-auth";

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  console.log("Checking departments table in Supabase...");
  const { data: depts, error: deptsErr } = await supabase.from("departments").select("*");
  if (deptsErr) {
    console.error("Error fetching departments table:", deptsErr.message);
  } else {
    console.log("Department Settings (Department Tab) DB records count:", depts?.length);
    console.log("Department Settings records:", depts);
  }

  console.log("\nSeeding 11 image departments into `nmr` table in DB...");
  for (const item of PRESEEDED_NMR_DEPARTMENTS) {
    const salt = generateSalt();
    const password_hash = await hashPasswordWithSalt(item.defaultPass, salt);
    
    // Upsert by department
    const { error: upsertErr } = await supabase.from("nmr").upsert(
      {
        s_no: item.s_no,
        department: item.department,
        username: item.username,
        password_hash,
        salt,
      },
      { onConflict: "department" }
    );

    if (upsertErr) {
      console.error(`Error inserting ${item.department}:`, upsertErr.message);
    } else {
      console.log(`Successfully stored in nmr table: ${item.s_no}. ${item.department} (${item.username})`);
    }
  }

  const { data: finalNmr } = await supabase.from("nmr").select("*");
  console.log("\nFinal count in DB `nmr` table:", finalNmr?.length);
}

main().catch(console.error);
