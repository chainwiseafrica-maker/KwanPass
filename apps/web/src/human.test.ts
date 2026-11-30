import { describe, expect, it } from "vitest";
import { classifyError } from "./human";

describe("human errors", () => {
  it("never repeats a raw domain error", () => {
    const notice = classifyError(new Error("127.0.0.1 is an invalid domain"));
    expect(notice.kind).toBe("passkey");
    expect(notice.text).not.toContain("127.0.0.1");
    expect(notice.text).toContain("Nothing was created");
  });

  it("names a cancelled signature, a missing wallet, and the wrong network", () => {
    expect(classifyError(new Error("The user aborted the request.")).kind).toBe("rejected");
    expect(classifyError(new Error("Freighter is not installed")).title).toBe("No wallet installed");
    expect(classifyError(new Error("Wrong network: mainnet")).text).toContain("Stellar Testnet");
  });
});
