import { describe, expect, it } from "vitest";
import {
  digitsPhone,
  driverProfileComplete,
  validFirstName,
  validFullName,
  validGhanaCard,
  validPermit,
  validPhone,
  validVehicle,
} from "./profile";

describe("rider and driver field checks", () => {
  it("accepts a Ghana mobile number with spaces or a +233 prefix", () => {
    expect(validPhone("024 123 4567")).toBe(true);
    expect(digitsPhone("+233241234567")).toBe("0241234567");
    expect(validPhone("+233 24 123 4567")).toBe(true);
    expect(validPhone("0201234567")).toBe(true);
    expect(validPhone("0501234567")).toBe(true);
    expect(validPhone("0801234567")).toBe(false);
    expect(validPhone("241234567")).toBe(false);
  });

  it("requires a driver's full name and lets a rider leave the first name blank", () => {
    expect(validFirstName("")).toBe(true);
    expect(validFirstName("Ama")).toBe(true);
    expect(validFullName("Ama")).toBe(false);
    expect(validFullName("Ama Mensah")).toBe(true);
  });

  it("checks the vehicle plate, the permit, and the Ghana Card number", () => {
    expect(validVehicle("gr 1234-21")).toBe(true);
    expect(validVehicle("GR1234-21")).toBe(false);
    expect(validVehicle("1234-21")).toBe(false);
    expect(validPermit("tp-10482")).toBe(true);
    expect(validPermit("12")).toBe(false);
    expect(validGhanaCard("gha-123456789-0")).toBe(true);
    expect(validGhanaCard("GHA-123456789-0")).toBe(true);
    expect(validGhanaCard("GHA-123-0")).toBe(false);
  });

  it("accepts a driver profile only when every field matches", () => {
    const driver = {
      fullName: "Ama Mensah",
      phone: "0241234567",
      momo: "0201234567",
      vehicle: "GR 1234-21",
      permit: "TP-10482",
    };
    expect(driverProfileComplete(driver)).toBe(true);
    expect(driverProfileComplete({ ...driver, vehicle: "nope" })).toBe(false);
    expect(driverProfileComplete(undefined)).toBe(false);
  });
});
