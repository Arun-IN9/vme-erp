import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { fetchVendorDepartments } from "./src/lib/attendance-api";

dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!;
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY!;

const supabase = createClient(supabaseUrl, supabaseKey);

async function main() {
  const { data: dbDepts } = await supabase.from("departments").select("*");
  console.log("DB departments table count:", dbDepts?.length);

  try {
    const vendorDepts = await fetchVendorDepartments();
    console.log("Vendor API departments count:", vendorDepts?.data?.length);
    console.log("Vendor API departments sample:", vendorDepts?.data?.slice(0, 10));
  } catch (err: any) {
    console.error("Vendor API error:", err.message);
  }
}

main().catch(console.error);
