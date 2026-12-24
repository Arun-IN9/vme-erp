import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!);

async function main() {
  const { data: empByEmail } = await supabase.from('hr_employees').select('*').eq('email', 'employee@precast.erp');
  console.log("By email employee@precast.erp:", empByEmail);

  const { data: emp00001 } = await supabase.from('hr_employees').select('*').eq('employee_id', '00001');
  console.log("By employee_id 00001:", emp00001);
}

main();
