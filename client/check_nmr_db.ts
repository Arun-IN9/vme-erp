import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import fs from "fs";

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  console.log("Checking Supabase connection and creating NMR tables...");

  // Test selecting from nmr table
  const { data, error } = await supabase.from("nmr").select("*").limit(5);
  if (error) {
    console.log("Note: nmr table status:", error.message);
  } else {
    console.log("nmr table existing count/records:", data?.length);
  }

  const { data: attData, error: attErr } = await supabase.from("nmr_attendance").select("*").limit(5);
  if (attErr) {
    console.log("Note: nmr_attendance table status:", attErr.message);
  } else {
    console.log("nmr_attendance table existing records:", attData?.length);
  }
}

main().catch(console.error);
