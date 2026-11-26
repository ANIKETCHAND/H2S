import { z } from "zod";
import { AqiStandardSchema } from "./air-quality.types";

export const MemberSensitivitySchema = z.enum([
  "infant_child",
  "elderly",
  "asthma_copd",
  "pregnant",
  "outdoor_worker",
  "general",
]);
export type MemberSensitivity = z.infer<typeof MemberSensitivitySchema>;

export const HouseholdMemberSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  ageYears: z.number().int().min(0).max(120),
  sensitivity: MemberSensitivitySchema,
  outdoorHoursDaily: z.number().min(0).max(24).optional(),
  notes: z.string().trim().max(240).optional(),
});
export type HouseholdMember = z.infer<typeof HouseholdMemberSchema>;

export const HomeTypeSchema = z.enum([
  "apartment",
  "independent_house",
  "townhouse",
  "studio",
  "dorm",
]);
export type HomeType = z.infer<typeof HomeTypeSchema>;

export const VentilationTypeSchema = z.enum([
  "natural_windows",
  "split_ac_recirculating",
  "central_hvac_filtered",
  "cross_ventilation",
  "mixed",
]);
export type VentilationType = z.infer<typeof VentilationTypeSchema>;

export const StoveTypeSchema = z.enum([
  "lpg_gas",
  "piped_natural_gas",
  "induction_electric",
  "biomass_solid_fuel",
  "mixed",
]);
export type StoveType = z.infer<typeof StoveTypeSchema>;

export const CommuteModeSchema = z.enum([
  "car_petrol_diesel",
  "car_ev",
  "two_wheeler",
  "public_transit",
  "walk_cycle",
  "work_from_home",
]);
export type CommuteMode = z.infer<typeof CommuteModeSchema>;

export const HouseholdProfileInputSchema = z.object({
  city: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  homeType: HomeTypeSchema,
  ventilationType: VentilationTypeSchema,
  hasHepaPurifier: z.boolean(),
  hasCorsiRosenthal: z.boolean(),
  stoveType: StoveTypeSchema,
  hasExhaustHood: z.boolean(),
  commuteMode: CommuteModeSchema,
  commuteKmDaily: z.number().min(0).max(300),
  usesIncense: z.boolean(),
  usesCandles: z.boolean(),
  members: z.array(HouseholdMemberSchema).min(1).max(20),
  aqiStandard: AqiStandardSchema.optional(),
});
export type HouseholdProfileInput = z.infer<typeof HouseholdProfileInputSchema>;

export const HouseholdProfileSchema = HouseholdProfileInputSchema.extend({
  id: z.string().min(1),
  createdAtIso: z.string().min(1),
  updatedAtIso: z.string().min(1),
});
export type HouseholdProfile = z.infer<typeof HouseholdProfileSchema>;
