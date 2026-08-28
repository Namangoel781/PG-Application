import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import {
  normalizeIndianPhone,
  renderTemplate,
  buildWhatsAppUrl,
} from "./whatsapp";
import { DEFAULT_WA_TEMPLATES, DEFAULT_NOTIFICATION_MATRIX } from "../db/schema";

describe("Automated WhatsApp Engine & Notification Matrix Services", () => {
  describe("Phone Normalization for WhatsApp", () => {
    it("converts 10-digit Indian phone number to 91XXXXXXXXXX", () => {
      expect(normalizeIndianPhone("9876543210")).toBe("919876543210");
    });

    it("cleans phone numbers with spaces, hyphens, and +91 prefix", () => {
      expect(normalizeIndianPhone("+91 98765-43210")).toBe("919876543210");
      expect(normalizeIndianPhone("+91-9876543210")).toBe("919876543210");
      expect(normalizeIndianPhone("09876543210")).toBe("919876543210");
    });

    it("handles already normalized 12-digit Indian format", () => {
      expect(normalizeIndianPhone("919876543210")).toBe("919876543210");
    });

    it("returns empty string for empty input", () => {
      expect(normalizeIndianPhone("")).toBe("");
    });
  });

  describe("Template Interpolation Engine", () => {
    it("correctly interpolates placeholders in rent invoice template", () => {
      const template = DEFAULT_WA_TEMPLATES.rent_invoice;
      const rendered = renderTemplate(template, {
        name: "Rahul Sharma",
        month: "August 2026",
        amount: "₹8,500",
        due_date: "05-Aug-2026",
        link: "https://pgapp.io/portal/xyz",
      });

      expect(rendered).toContain("Rahul Sharma");
      expect(rendered).toContain("August 2026");
      expect(rendered).toContain("₹8,500");
      expect(rendered).toContain("05-Aug-2026");
      expect(rendered).toContain("https://pgapp.io/portal/xyz");
    });

    it("correctly interpolates gate pass and complaint update templates", () => {
      const gateTemplate = DEFAULT_WA_TEMPLATES.gate_pass;
      const renderedGate = renderTemplate(gateTemplate, {
        guest_name: "Amit Kumar",
        tenant_name: "Rahul Sharma",
        org: "Stanza Residency",
        pass_code: "GP-9482",
        date: "21-Aug-2026",
      });

      expect(renderedGate).toContain("Amit Kumar");
      expect(renderedGate).toContain("GP-9482");
      expect(renderedGate).toContain("Stanza Residency");

      const complaintTemplate = DEFAULT_WA_TEMPLATES.complaint;
      const renderedComplaint = renderTemplate(complaintTemplate, {
        name: "Rahul",
        ticket_id: "TICK-401",
        category: "Plumbing",
        status: "RESOLVED",
        note: "Tap fixed",
      });

      expect(renderedComplaint).toContain("TICK-401");
      expect(renderedComplaint).toContain("Plumbing");
      expect(renderedComplaint).toContain("RESOLVED");
    });

    it("correctly interpolates staff_credentials template for Owner, Co-Owner, and Manager", () => {
      const template = DEFAULT_WA_TEMPLATES.staff_credentials;
      const renderedOwner = renderTemplate(template, {
        org: "Sunrise Stays",
        name: "Vikram Malhotra",
        role_title: "Owner",
        login_url: "http://localhost:3000/login",
        email: "vikram@pg.com",
        password: "OwnerPassword123!",
        property_line: "",
      });

      expect(renderedOwner).toContain("Welcome to Sunrise Stays, Vikram Malhotra!");
      expect(renderedOwner).toContain("added as Owner.");
      expect(renderedOwner).toContain("vikram@pg.com");
      expect(renderedOwner).toContain("OwnerPassword123!");
      expect(renderedOwner).toContain("http://localhost:3000/login");

      const renderedManager = renderTemplate(template, {
        org: "Sunrise Stays",
        name: "Ramesh Verma",
        role_title: "Property Manager",
        login_url: "http://localhost:3000/login",
        email: "ramesh@pg.com",
        password: "ManagerPassword456!",
        property_line: "• *Assigned Property:* Sunrise Block A\n",
      });

      expect(renderedManager).toContain("Welcome to Sunrise Stays, Ramesh Verma!");
      expect(renderedManager).toContain("added as Property Manager.");
      expect(renderedManager).toContain("ramesh@pg.com");
      expect(renderedManager).toContain("ManagerPassword456!");
      expect(renderedManager).toContain("Assigned Property:* Sunrise Block A");
    });

    it("handles missing variables gracefully without crashing", () => {
      const template = "Hello {{name}}, your balance is {{amount}}.";
      const rendered = renderTemplate(template, { name: "Ankit" });
      expect(rendered).toBe("Hello Ankit, your balance is .");
    });
  });

  describe("WhatsApp URL Generation", () => {
    it("generates correct https://wa.me link with encoded URI text", () => {
      const phone = "919876543210";
      const message = "Hi Rahul, your rent is ₹8,500.";
      const url = buildWhatsAppUrl(phone, message);

      expect(url).toBe(
        `https://wa.me/919876543210?text=${encodeURIComponent(message)}`
      );
    });
  });

  describe("Notification Matrix Defaults", () => {
    it("verifies essential automated triggers are enabled by default", () => {
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_invoice_created).toBe(true);
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_rent_reminder).toBe(true);
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_payment_receipt).toBe(true);
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_welcome_onboarding).toBe(true);
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_gate_pass_approved).toBe(true);
      expect(DEFAULT_NOTIFICATION_MATRIX.auto_complaint_status).toBe(true);
    });
  });
});
