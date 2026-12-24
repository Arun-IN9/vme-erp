import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format, parseISO } from "date-fns";

export interface CompanyHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  type: "National Holiday" | "Mandatory Holiday" | "Festival Holiday" | "State Holiday" | "Restricted Holiday" | "Company Special";
  plantClosed: boolean;
  description?: string;
  created_at?: string;
  source?: "indian_catalog" | "custom";
}

export interface IndianCatalogHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  type: "National Holiday" | "Mandatory Holiday" | "Festival Holiday" | "State Holiday" | "Restricted Holiday";
  jurisdiction: "All India" | "Tamil Nadu";
  gazetteRef?: string;
  plantClosed: boolean;
  description: string;
}

export const INDIAN_HOLIDAYS_CATALOG: IndianCatalogHoliday[] = [
  // ================= 2024 =================
  { date: "2024-01-01", name: "New Year's Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "Public Holiday", plantClosed: true, description: "Celebration of the New Year" },
  { date: "2024-01-14", name: "Bhogi", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN State Festival", plantClosed: true, description: "Eve of Pongal harvest festival" },
  { date: "2024-01-15", name: "Thai Pongal / Makar Sankranti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Harvest Festival" },
  { date: "2024-01-16", name: "Thiruvalluvar Day / Mattu Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Saint Thiruvalluvar Day & Cattle Worship" },
  { date: "2024-01-17", name: "Uzhavar Thirunal / Kaanum Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: false, description: "Farmers appreciation day" },
  { date: "2024-01-26", name: "Republic Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Commemoration of the Constitution of India" },
  { date: "2024-03-29", name: "Good Friday", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christian holy day" },
  { date: "2024-04-11", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic festival marking end of Ramadan" },
  { date: "2024-04-14", name: "Tamil New Year / Dr. B.R. Ambedkar Jayanti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Puthandu & Ambedkar Jayanti" },
  { date: "2024-05-01", name: "May Day / International Labour Day", type: "Mandatory Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Worldwide Labour Day celebration" },
  { date: "2024-06-17", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic Feast of Sacrifice" },
  { date: "2024-07-17", name: "Muharram", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic New Year holy observance" },
  { date: "2024-08-15", name: "Independence Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Indian Independence Day" },
  { date: "2024-08-26", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Gokulashtami & Lord Krishna Birthday" },
  { date: "2024-09-07", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Lord Ganesha festival celebration" },
  { date: "2024-09-16", name: "Milad-un-Nabi (Prophet's Birthday)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Birth of Prophet Muhammad" },
  { date: "2024-10-02", name: "Mahatma Gandhi Jayanti", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Birth of Mahatma Gandhi" },
  { date: "2024-10-11", name: "Ayudha Pooja / Saraswathi Pooja", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Worship of factory machinery, vehicles and tools" },
  { date: "2024-10-12", name: "Vijaya Dasami", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Triumph of good over evil" },
  { date: "2024-10-31", name: "Deepavali", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms) / GoI", plantClosed: true, description: "Grand Festival of Lights" },
  { date: "2024-12-25", name: "Christmas", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Celebration of the birth of Jesus Christ" },

  // ================= 2025 =================
  { date: "2025-01-01", name: "New Year's Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "Public Holiday", plantClosed: true, description: "Celebration of the New Year" },
  { date: "2025-01-14", name: "Bhogi", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN State Festival", plantClosed: true, description: "Eve of Pongal harvest festival" },
  { date: "2025-01-15", name: "Thai Pongal / Makar Sankranti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Major Tamil Harvest Festival" },
  { date: "2025-01-16", name: "Thiruvalluvar Day / Mattu Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Honoring Saint Thiruvalluvar & Cattle" },
  { date: "2025-01-17", name: "Uzhavar Thirunal / Kaanum Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: false, description: "Farmers celebration day" },
  { date: "2025-01-26", name: "Republic Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "National Republic Day celebration" },
  { date: "2025-03-31", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic festival marking the end of Ramadan" },
  { date: "2025-04-14", name: "Tamil New Year / Dr. B.R. Ambedkar Jayanti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Puthandu & Ambedkar Jayanti" },
  { date: "2025-04-18", name: "Good Friday", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christian holy observance" },
  { date: "2025-05-01", name: "May Day / International Labour Day", type: "Mandatory Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Worker rights & labour celebration" },
  { date: "2025-06-07", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Feast of Sacrifice" },
  { date: "2025-07-06", name: "Muharram", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic New Year holy observance" },
  { date: "2025-08-15", name: "Independence Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Indian Independence Day" },
  { date: "2025-08-16", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Gokulashtami & Lord Krishna Birthday" },
  { date: "2025-08-27", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Ganesh Chaturthi Pooja celebration" },
  { date: "2025-09-05", name: "Milad-un-Nabi (Prophet's Birthday)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Birth of Prophet Muhammad" },
  { date: "2025-10-01", name: "Ayudha Pooja / Saraswathi Pooja", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Worship of factory machinery, vehicles and tools" },
  { date: "2025-10-02", name: "Mahatma Gandhi Jayanti / Vijaya Dasami", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Birth of Mahatma Gandhi & Dussehra" },
  { date: "2025-10-20", name: "Deepavali", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms) / GoI", plantClosed: true, description: "Grand Festival of Lights" },
  { date: "2025-12-25", name: "Christmas", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Celebration of the birth of Jesus Christ" },

  // ================= 2026 =================
  { date: "2026-01-01", name: "New Year's Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "Public Holiday", plantClosed: true, description: "Celebration of the New Year" },
  { date: "2026-01-14", name: "Bhogi / Pongal Eve", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN State Festival", plantClosed: true, description: "Tamil harvest festival eve" },
  { date: "2026-01-15", name: "Thai Pongal", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Major Tamil harvest festival" },
  { date: "2026-01-16", name: "Thiruvalluvar Day / Mattu Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Commemoration of celebrated Tamil poet & Cattle" },
  { date: "2026-01-17", name: "Uzhavar Thirunal / Kaanum Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: false, description: "Farmers appreciation day" },
  { date: "2026-01-26", name: "Republic Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "National Republic Day celebration" },
  { date: "2026-03-20", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic festival marking the end of Ramadan" },
  { date: "2026-04-03", name: "Good Friday", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christian solemn observance" },
  { date: "2026-04-14", name: "Tamil New Year / Dr. B.R. Ambedkar Jayanti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Puthandu & Ambedkar Jayanti" },
  { date: "2026-05-01", name: "May Day / International Labour Day", type: "Mandatory Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Worker rights and labour celebration" },
  { date: "2026-05-27", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Sacred Islamic Feast of Sacrifice" },
  { date: "2026-06-25", name: "Muharram", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Islamic New Year Remembrance" },
  { date: "2026-08-15", name: "Independence Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Indian Independence Day" },
  { date: "2026-08-26", name: "Milad-un-Nabi (Prophet's Birthday)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Birth of Prophet Muhammad" },
  { date: "2026-09-04", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Gokulashtami & Lord Krishna Birthday" },
  { date: "2026-09-14", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Ganesh Chaturthi Pooja celebration" },
  { date: "2026-10-02", name: "Mahatma Gandhi Jayanti", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Father of the Nation Birthday" },
  { date: "2026-10-19", name: "Ayudha Pooja", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Industrial machinery & factory tools pooja" },
  { date: "2026-10-20", name: "Vijaya Dasami", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Dussehra & Vijaya Dasami" },
  { date: "2026-11-08", name: "Deepavali", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms) / GoI", plantClosed: true, description: "Grand Festival of Lights" },
  { date: "2026-12-25", name: "Christmas", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christmas celebration" },

  // ================= 2027 =================
  { date: "2027-01-01", name: "New Year's Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "Public Holiday", plantClosed: true, description: "Celebration of the New Year" },
  { date: "2027-01-14", name: "Bhogi", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN State Festival", plantClosed: true, description: "Pongal Eve" },
  { date: "2027-01-15", name: "Thai Pongal", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil harvest festival" },
  { date: "2027-01-16", name: "Thiruvalluvar Day / Mattu Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Thiruvalluvar Commemoration & Cattle" },
  { date: "2027-01-17", name: "Uzhavar Thirunal / Kaanum Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: false, description: "Farmer festival" },
  { date: "2027-01-26", name: "Republic Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Republic Day" },
  { date: "2027-03-10", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Id-ul-Fitr" },
  { date: "2027-03-26", name: "Good Friday", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Good Friday" },
  { date: "2027-04-14", name: "Tamil New Year / Dr. Ambedkar Jayanti", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Puthandu & Ambedkar Jayanti" },
  { date: "2027-05-01", name: "May Day / Labour Day", type: "Mandatory Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Labour Day" },
  { date: "2027-05-17", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Eid-al-Adha" },
  { date: "2027-06-15", name: "Muharram", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Muharram" },
  { date: "2027-08-15", name: "Independence Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Independence Day" },
  { date: "2027-08-25", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Krishna Janmashtami" },
  { date: "2027-09-04", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Ganesh Chaturthi" },
  { date: "2027-10-02", name: "Mahatma Gandhi Jayanti", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Gandhi Jayanti" },
  { date: "2027-10-09", name: "Ayudha Pooja", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Ayudha Pooja" },
  { date: "2027-10-10", name: "Vijaya Dasami", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Vijaya Dasami" },
  { date: "2027-10-28", name: "Deepavali", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms) / GoI", plantClosed: true, description: "Deepavali" },
  { date: "2027-12-25", name: "Christmas", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christmas Day" },

  // ================= 2028 =================
  { date: "2028-01-01", name: "New Year's Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "Public Holiday", plantClosed: true, description: "Celebration of the New Year" },
  { date: "2028-01-14", name: "Bhogi", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN State Festival", plantClosed: true, description: "Pongal Eve" },
  { date: "2028-01-15", name: "Thai Pongal", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil harvest festival" },
  { date: "2028-01-16", name: "Thiruvalluvar Day / Mattu Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Thiruvalluvar Day & Cattle Worship" },
  { date: "2028-01-17", name: "Uzhavar Thirunal / Kaanum Pongal", type: "State Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: false, description: "Farmer festival" },
  { date: "2028-01-26", name: "Republic Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Republic Day" },
  { date: "2028-02-28", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Id-ul-Fitr" },
  { date: "2028-04-14", name: "Tamil New Year / Dr. Ambedkar Jayanti & Good Friday", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Tamil Puthandu, Ambedkar Jayanti & Good Friday" },
  { date: "2028-05-01", name: "May Day / Labour Day", type: "Mandatory Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Labour Day" },
  { date: "2028-05-05", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Eid-al-Adha" },
  { date: "2028-06-03", name: "Muharram", type: "Festival Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / TN Gazette", plantClosed: true, description: "Muharram" },
  { date: "2028-08-13", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Gokulashtami & Lord Krishna Birthday" },
  { date: "2028-08-15", name: "Independence Day", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Independence Day" },
  { date: "2028-08-24", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms)", plantClosed: true, description: "Ganesh Chaturthi" },
  { date: "2028-10-02", name: "Mahatma Gandhi Jayanti", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette", plantClosed: true, description: "Gandhi Jayanti" },
  { date: "2028-10-17", name: "Deepavali", type: "Mandatory Holiday", jurisdiction: "Tamil Nadu", gazetteRef: "TN Govt Gazette G.O. (Ms) / GoI", plantClosed: true, description: "Deepavali" },
  { date: "2028-12-25", name: "Christmas", type: "National Holiday", jurisdiction: "All India", gazetteRef: "GoI Central Gazette / NI Act", plantClosed: true, description: "Christmas Day" },
];

let inMemoryCompanyHolidays: CompanyHoliday[] = [];

export function getStoredCompanyHolidays(): CompanyHoliday[] {
  return inMemoryCompanyHolidays;
}

export function saveStoredCompanyHolidays(holidays: CompanyHoliday[]) {
  inMemoryCompanyHolidays = holidays;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("vme_holidays_updated", { detail: holidays }));
  }
}

export function useCompanyHolidays() {
  const qc = useQueryClient();

  useEffect(() => {
    const handleUpdate = () => {
      qc.invalidateQueries({ queryKey: ["company_holidays"] });
    };
    window.addEventListener("vme_holidays_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener("vme_holidays_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, [qc]);

  return useQuery({
    queryKey: ["company_holidays"],
    queryFn: async (): Promise<CompanyHoliday[]> => {
      // 1. Fetch only HR-alloted and applied holidays from Supabase holiday_calender table
      try {
        const { data, error } = await (supabase as any)
          .from("holiday_calender")
          .select("*")
          .order("date", { ascending: true });

        if (!error && Array.isArray(data)) {
          const mapped: CompanyHoliday[] = data.map((row: any) => {
            let name = row.name;
            let description = row.description || "";
            // Auto-correct any legacy record with wrong mapping for 2026-09-04
            if (row.date === "2026-09-04" && name.toLowerCase().includes("vinayagar")) {
              name = "Krishna Jayanthi (Janmashtami)";
              description = "Gokulashtami & Lord Krishna Birthday";
            }
            return {
              id: row.id || `hol_${row.date}`,
              date: row.date,
              name,
              type: row.type || "Festival Holiday",
              plantClosed: row.plant_closed ?? row.plantClosed ?? true,
              description,
              created_at: row.created_at || new Date().toISOString(),
              source: row.source || "custom",
            };
          });
          return mapped;
        }
      } catch (e) {
        console.error("Error loading holiday_calender table:", e);
      }

      // 2. Fallback to localStorage applied company holidays
      const local = getStoredCompanyHolidays();
      return local.map((h) => {
        if (h.date === "2026-09-04" && h.name.toLowerCase().includes("vinayagar")) {
          return {
            ...h,
            name: "Krishna Jayanthi (Janmashtami)",
            description: "Gokulashtami & Lord Krishna Birthday",
          };
        }
        return h;
      });
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

export function getIndianHolidaysForDate(dateStr: string): IndianCatalogHoliday[] {
  return INDIAN_HOLIDAYS_CATALOG.filter((h) => h.date === dateStr);
}

export function getIndianHolidaysForMonth(year: number, month: number): IndianCatalogHoliday[] {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return INDIAN_HOLIDAYS_CATALOG.filter((h) => h.date.startsWith(prefix));
}

export function getIndianHolidaysForYear(year: number): IndianCatalogHoliday[] {
  const prefix = `${year}-`;
  return INDIAN_HOLIDAYS_CATALOG.filter((h) => h.date.startsWith(prefix));
}

export function getTamilNaduHolidaysForYear(year: number): IndianCatalogHoliday[] {
  const prefix = `${year}-`;
  return INDIAN_HOLIDAYS_CATALOG.filter((h) => h.date.startsWith(prefix) && h.jurisdiction === "Tamil Nadu");
}

export function getNationalHolidaysForYear(year: number): IndianCatalogHoliday[] {
  const prefix = `${year}-`;
  return INDIAN_HOLIDAYS_CATALOG.filter((h) => h.date.startsWith(prefix) && h.jurisdiction === "All India");
}

export function createHolidayMap(holidays: CompanyHoliday[] = []): Map<string, CompanyHoliday> {
  const map = new Map<string, CompanyHoliday>();
  holidays.forEach((h) => {
    map.set(h.date, h);
  });
  return map;
}
