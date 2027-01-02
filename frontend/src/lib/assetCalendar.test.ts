import { describe, expect, it } from "vitest";
import { bookingEvents, calendarWeeks, careAhead, careEvents, doneCare, monthDays, nextEvent, shiftMonth } from "./assetCalendar.ts";
import type { LiveBooking, LiveSop, LiveTask } from "./mcp.ts";

const REF = "folio://office/of1/property/prp-1";
const booking = (over: Partial<LiveBooking>): LiveBooking => ({
  id: "b", office_id: "of1", subject_ref: REF, starts_on: "2027-06-11", ends_on: "2027-06-14",
  holder_name: "Eleanor", kind: "guest", status: "confirmed", ...over,
});

describe("asset calendar", () => {
  it("tells of the people who live there without taking a day from a stay", () => {
    const events = bookingEvents([
      booking({ id: "home", kind: "booking", booking_kind: "residence", holder_name: "Ada Ash", co_holders: ["Bea Ash"], starts_on: "2027-01-01", ends_on: "2027-12-31" }),
      booking({ id: "stay", holder_name: "Cam", starts_on: "2027-06-04", ends_on: "2027-06-06" }),
    ]);
    expect(nextEvent(events, "2027-06-01")?.id).toBe("booking-stay");
    const weeks = calendarWeeks("2027-06", events);
    expect(weeks.flatMap((week) => week.bands).every((band) => band.id === "booking-stay")).toBe(true);
    const fourth = weeks.flatMap((week) => week.days).find((item) => item.iso === "2027-06-04")!;
    expect(fourth.events.map((event) => [event.title, event.kind])).toEqual([["Cam", "Guest stay"], ["Ada Ash and Bea Ash", "In residence"]]);
  });

  it("leaves out canceled stays and treats a maintenance hold as care", () => {
    const events = bookingEvents([
      booking({ id: "1" }),
      booking({ id: "2", status: "canceled" }),
      booking({ id: "3", kind: "maintenance_hold", purpose: "Roof", holder_name: "Steward" }),
      booking({ id: "4", status: "requested" }),
    ]);
    expect(events.map((event) => [event.id, event.care, event.pending, event.title])).toEqual([
      ["booking-1", false, false, "Eleanor"],
      ["booking-3", true, false, "Roof"],
      ["booking-4", false, true, "Eleanor"],
    ]);
  });

  it("keeps only this asset's open work", () => {
    const task = (over: Partial<LiveTask>): LiveTask => ({ id: "w", office_id: "of1", title: "Chimney", subject_ref: REF, due: "2027-06-03", status: "open", ...over });
    const sop = (over: Partial<LiveSop>): LiveSop => ({ id: "s", office_id: "of1", subject_ref: REF, title: "Filters", category: "hvac", cadence: "monthly", next_due: "2027-06-20", ...over });
    const events = careEvents(
      [task({ id: "1" }), task({ id: "2", status: "done" }), task({ id: "3", subject_ref: "other" }), task({ id: "4", subject_ref: "", subject: "Primary Residence" }), task({ id: "5", due: "" })],
      [sop({ id: "1" }), sop({ id: "2", archived: true }), sop({ id: "3", subject_ref: "other" })],
      { ref: REF },
    );
    expect(events.map((event) => event.id)).toEqual(["task-1", "sop-1"]);
  });

  it("tells finished care from care still to come", () => {
    const subject = { ref: REF };
    const tasks: LiveTask[] = [
      { id: "1", office_id: "of1", title: "Chimney", subject_ref: REF, due: "2027-06-03", status: "done" },
      { id: "2", office_id: "of1", title: "Filters", subject_ref: REF, due: "2027-06-01", status: "done" },
      { id: "3", office_id: "of1", title: "Gutters", subject_ref: REF, due: "2027-06-02", status: "open" },
      { id: "4", office_id: "of1", title: "Bilge", subject_ref: "other", due: "2027-06-09", status: "done" },
      { id: "5", office_id: "of1", title: "Septic", subject_ref: REF, due: "2027-05-20", completed_on: "2027-05-28", status: "done" },
    ];
    const sops: LiveSop[] = [{ id: "s", office_id: "of1", subject_ref: REF, title: "Filters", category: "hvac", cadence: "monthly", next_due: "2027-07-01", last_completed_at: "2027-06-05" }];
    expect(doneCare(tasks, sops, subject)).toEqual([
      { title: "Filters", day: "2027-06-05", recorded: true },
      { title: "Chimney", day: "2027-06-03", recorded: false },
      { title: "Septic", day: "2027-05-28", recorded: true },
    ]);
    const services = [
      { id: "v", office_id: "of1", subject_ref: REF, title: "Boiler service", serviced_on: "2027-06-07" },
      { id: "x", office_id: "of1", subject_ref: "other", title: "Hull paint", serviced_on: "2027-06-08" },
    ];
    expect(doneCare(tasks, sops, subject, services)[0]).toEqual({ title: "Boiler service", day: "2027-06-07", recorded: true });
    const holds = bookingEvents([
      booking({ id: "past", kind: "maintenance_hold", starts_on: "2027-06-01", ends_on: "2027-06-02" }),
      booking({ id: "roof", kind: "maintenance_hold", starts_on: "2027-06-20", ends_on: "2027-06-21" }),
      booking({ id: "stay" }),
    ]);
    expect(careAhead([...careEvents(tasks, sops, subject), ...holds], "2027-06-10").map((event) => event.id)).toEqual(["task-3", "booking-roof", "sop-s"]);
  });

  it("carries a stay across weeks and past the end of the month", () => {
    const weeks = calendarWeeks("2027-06", bookingEvents([booking({ starts_on: "2027-06-24", ends_on: "2027-07-03" })]));
    expect(weeks[0].days[0]).toMatchObject({ number: 1, column: 3 });
    expect(weeks.at(-1)!.days.at(-1)!.number).toBe(30);
    expect(weeks.flatMap((week) => week.bands.map((band) => [band.column, band.span]))).toEqual([[5, 3], [1, 4]]);
  });

  it("turns months across the year and finds the next event", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(monthDays("2028-02").last).toBe("2028-02-29");
    const events = bookingEvents([booking({ id: "late", starts_on: "2027-07-01", ends_on: "2027-07-02" }), booking({ id: "now" })]);
    expect(nextEvent(events, "2027-06-12")?.id).toBe("booking-now");
    expect(nextEvent(events, "2027-08-01")).toBeNull();
  });
});
