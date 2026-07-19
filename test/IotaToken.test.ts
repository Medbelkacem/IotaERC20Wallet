import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-network-helpers";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import type { IotaToken } from "../typechain-types";

/**
 * IotaToken unit tests.
 *
 * IPO
 *   INPUT    a freshly deployed token and a set of funded signers.
 *   PROCESS  exercise every branch of `constructor`, `balanceOf` and
 *            `transfer`, including all revert paths.
 *   OUTPUT   assertions on returned values, storage state, and emitted events.
 *
 * Organised around the security threats the contract defends against —
 * overdraft, underflow, overflow, zero address, and precision — plus the
 * ERC-20 conformance details that are easy to get subtly wrong (zero-value
 * transfers, exact-balance drains, the mint event).
 *
 * Every quantity is a native `bigint`. The `n` suffix on literals is not
 * decoration: `10n ** 18n` is exact, whereas `10 ** 18` is an IEEE-754 double
 * and already inexact at this magnitude.
 */
describe("IotaToken", () => {
  const NAME = "Iota Token";
  const SYMBOL = "IOTA";
  const SUPPLY_WHOLE = 1_000_000n;
  const ONE_TOKEN = 10n ** 18n;
  const TOTAL_SUPPLY = SUPPLY_WHOLE * ONE_TOKEN;

  interface Deployment {
    token: IotaToken;
    deployer: HardhatEthersSigner;
    alice: HardhatEthersSigner;
    bob: HardhatEthersSigner;
    carol: HardhatEthersSigner;
  }

  /**
   * A fixture snapshots chain state once and reverts to it before each test.
   * Far faster than redeploying, and it guarantees test isolation: no test can
   * observe state left behind by another.
   */
  async function deployTokenFixture(): Promise<Deployment> {
    const [deployer, alice, bob, carol] = await ethers.getSigners();
    const factory = await ethers.getContractFactory("IotaToken");
    const token = await factory.deploy(NAME, SYMBOL, SUPPLY_WHOLE);
    await token.waitForDeployment();
    return { token, deployer, alice, bob, carol };
  }

  // =====================================================================
  describe("Deployment", () => {
    it("records the metadata it was constructed with", async () => {
      const { token } = await loadFixture(deployTokenFixture);

      expect(await token.name()).to.equal(NAME);
      expect(await token.symbol()).to.equal(SYMBOL);
    });

    it("fixes decimals at the ERC-20 standard of 18", async () => {
      const { token } = await loadFixture(deployTokenFixture);
      expect(await token.decimals()).to.equal(18n);
    });

    it("scales the initial supply by 10**decimals", async () => {
      const { token } = await loadFixture(deployTokenFixture);
      expect(await token.totalSupply()).to.equal(TOTAL_SUPPLY);
    });

    it("assigns the entire supply to the deployer", async () => {
      const { token, deployer } = await loadFixture(deployTokenFixture);
      expect(await token.balanceOf(deployer.address)).to.equal(TOTAL_SUPPLY);
    });

    it("leaves every other account with a zero balance", async () => {
      const { token, alice, bob, carol } = await loadFixture(deployTokenFixture);

      for (const account of [alice, bob, carol]) {
        expect(await token.balanceOf(account.address)).to.equal(0n);
      }
    });

    it("emits Transfer from the zero address for the mint", async () => {
      // Indexers rebuild balances by replaying Transfer logs. Without this
      // event the deployer's supply would appear from nowhere and every
      // off-chain reconstruction of the ledger would fail to reconcile.
      const [deployer] = await ethers.getSigners();
      const factory = await ethers.getContractFactory("IotaToken");
      const token = await factory.deploy(NAME, SYMBOL, SUPPLY_WHOLE);

      await expect(token.deploymentTransaction())
        .to.emit(token, "Transfer")
        .withArgs(ethers.ZeroAddress, deployer.address, TOTAL_SUPPLY);
    });

    it("reverts on an empty name", async () => {
      const factory = await ethers.getContractFactory("IotaToken");
      await expect(factory.deploy("", SYMBOL, SUPPLY_WHOLE)).to.be.revertedWithCustomError(
        factory,
        "EmptyName",
      );
    });

    it("reverts on an empty symbol", async () => {
      const factory = await ethers.getContractFactory("IotaToken");
      await expect(factory.deploy(NAME, "", SUPPLY_WHOLE)).to.be.revertedWithCustomError(
        factory,
        "EmptySymbol",
      );
    });

    it("reverts on a zero initial supply", async () => {
      const factory = await ethers.getContractFactory("IotaToken");
      await expect(factory.deploy(NAME, SYMBOL, 0n)).to.be.revertedWithCustomError(
        factory,
        "ZeroInitialSupply",
      );
    });

    it("reverts rather than wrapping when the scaled supply overflows", async () => {
      // The largest supply that still fits is floor((2**256-1) / 10**18);
      // one more than that is the first value whose scaling overflows.
      const factory = await ethers.getContractFactory("IotaToken");
      const largestSafe = (2n ** 256n - 1n) / ONE_TOKEN;

      await expect(factory.deploy(NAME, SYMBOL, largestSafe + 1n)).to.be.reverted;
    });

    it("still deploys at the largest representable supply", async () => {
      // The guard must reject overflow without also rejecting the largest
      // legitimate supply. Tested explicitly because an over-strict bound here
      // would be invisible until someone tried to use it.
      const factory = await ethers.getContractFactory("IotaToken");
      const largestSafe = (2n ** 256n - 1n) / ONE_TOKEN;

      const token = await factory.deploy(NAME, SYMBOL, largestSafe);
      expect(await token.totalSupply()).to.equal(largestSafe * ONE_TOKEN);
    });
  });

  // =====================================================================
  describe("balanceOf", () => {
    it("returns zero for an address that has never held the token", async () => {
      const { token, alice } = await loadFixture(deployTokenFixture);
      expect(await token.balanceOf(alice.address)).to.equal(0n);
    });

    it("reads the zero address without reverting", async () => {
      // The zero-address guard applies to the transfer RECIPIENT, not to reads.
      // Querying a guaranteed-zero balance is harmless.
      const { token } = await loadFixture(deployTokenFixture);
      expect(await token.balanceOf(ethers.ZeroAddress)).to.equal(0n);
    });

    it("reads the contract's own address without reverting", async () => {
      const { token } = await loadFixture(deployTokenFixture);
      expect(await token.balanceOf(await token.getAddress())).to.equal(0n);
    });

    it("does not mutate state", async () => {
      // `view` makes this a compile-time guarantee; the test documents the
      // intent and would catch that guarantee being dropped in a refactor.
      const { token, deployer } = await loadFixture(deployTokenFixture);

      const before = await token.balanceOf(deployer.address);
      await token.balanceOf(deployer.address);

      expect(await token.balanceOf(deployer.address)).to.equal(before);
      expect(await token.totalSupply()).to.equal(TOTAL_SUPPLY);
    });

    it("reflects the exact post-transfer balance", async () => {
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const amount = 12_345n * ONE_TOKEN;

      await token.transfer(alice.address, amount);

      expect(await token.balanceOf(alice.address)).to.equal(amount);
      expect(await token.balanceOf(deployer.address)).to.equal(TOTAL_SUPPLY - amount);
    });
  });

  // =====================================================================
  describe("transfer — success paths", () => {
    it("debits the sender and credits the recipient by the same amount", async () => {
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const amount = 250n * ONE_TOKEN;

      await expect(token.transfer(alice.address, amount)).to.changeTokenBalances(
        token,
        [deployer, alice],
        [-amount, amount],
      );
    });

    it("emits Transfer with the correct from, to and value", async () => {
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const amount = 42n * ONE_TOKEN;

      await expect(token.transfer(alice.address, amount))
        .to.emit(token, "Transfer")
        .withArgs(deployer.address, alice.address, amount);
    });

    it("returns true", async () => {
      // `.transfer(...)` sends a transaction and resolves to a receipt, so the
      // declared return value must be read with a static call.
      const { token, alice } = await loadFixture(deployTokenFixture);
      expect(await token.transfer.staticCall(alice.address, ONE_TOKEN)).to.equal(true);
    });

    it("lets a recipient forward tokens onward", async () => {
      const { token, alice, bob } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 100n * ONE_TOKEN);
      await token.connect(alice).transfer(bob.address, 40n * ONE_TOKEN);

      expect(await token.balanceOf(alice.address)).to.equal(60n * ONE_TOKEN);
      expect(await token.balanceOf(bob.address)).to.equal(40n * ONE_TOKEN);
    });

    it("conserves total supply across a chain of transfers", async () => {
      const { token, deployer, alice, bob, carol } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 1_000n * ONE_TOKEN);
      await token.connect(alice).transfer(bob.address, 400n * ONE_TOKEN);
      await token.connect(bob).transfer(carol.address, 150n * ONE_TOKEN);
      await token.connect(carol).transfer(alice.address, 75n * ONE_TOKEN);

      const sum =
        (await token.balanceOf(deployer.address)) +
        (await token.balanceOf(alice.address)) +
        (await token.balanceOf(bob.address)) +
        (await token.balanceOf(carol.address));

      // The invariant that matters: value moves, it is never created or lost.
      expect(sum).to.equal(TOTAL_SUPPLY);
      expect(await token.totalSupply()).to.equal(TOTAL_SUPPLY);
    });

    it("handles many sequential transfers without drift", async () => {
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const each = 7n * ONE_TOKEN;
      const rounds = 25;

      for (let i = 0; i < rounds; i++) {
        await token.transfer(alice.address, each);
      }

      const moved = each * BigInt(rounds);
      expect(await token.balanceOf(alice.address)).to.equal(moved);
      expect(await token.balanceOf(deployer.address)).to.equal(TOTAL_SUPPLY - moved);
    });
  });

  // =====================================================================
  describe("Security — overdraft", () => {
    it("blocks a transfer of more than the sender holds", async () => {
      const { token, alice, bob } = await loadFixture(deployTokenFixture);
      // Alice holds nothing at all.
      await expect(
        token.connect(alice).transfer(bob.address, ONE_TOKEN),
      ).to.be.revertedWith("Insufficient funds");
    });

    it("blocks an overdraft of exactly one base unit", async () => {
      // The boundary is where off-by-one errors live: balance + 1 must fail.
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const balance = await token.balanceOf(deployer.address);

      await expect(token.transfer(alice.address, balance + 1n)).to.be.revertedWith(
        "Insufficient funds",
      );
    });

    it("blocks an overdraft after a partial spend", async () => {
      const { token, alice, bob } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 10n * ONE_TOKEN);
      await token.connect(alice).transfer(bob.address, 6n * ONE_TOKEN);

      // Alice now holds 4; spending 5 must fail.
      await expect(
        token.connect(alice).transfer(bob.address, 5n * ONE_TOKEN),
      ).to.be.revertedWith("Insufficient funds");
    });

    it("leaves both balances untouched after a rejected transfer", async () => {
      // A revert unwinds the entire call frame — there is no partial state.
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const senderBefore = await token.balanceOf(deployer.address);
      const recipientBefore = await token.balanceOf(alice.address);

      await expect(token.transfer(alice.address, senderBefore + 1n)).to.be.reverted;

      expect(await token.balanceOf(deployer.address)).to.equal(senderBefore);
      expect(await token.balanceOf(alice.address)).to.equal(recipientBefore);
    });

    it("emits no event when a transfer is rejected", async () => {
      // Note the shape of this test. `expect(tx).to.not.emit(...)` cannot be
      // used here: that matcher awaits the transaction, so a revert propagates
      // out as a raw error instead of a clean assertion. The log history is
      // compared before and after instead, which tests the actual claim —
      // a rejected transfer leaves no trace in the event stream.
      const { token, alice, bob } = await loadFixture(deployTokenFixture);
      const allTransfers = token.filters.Transfer();

      const before = await token.queryFilter(allTransfers);

      await expect(
        token.connect(alice).transfer(bob.address, ONE_TOKEN),
      ).to.be.revertedWith("Insufficient funds");

      const after = await token.queryFilter(allTransfers);
      expect(after.length).to.equal(before.length);
    });
  });

  // =====================================================================
  describe("Security — underflow and overflow", () => {
    it("never wraps a zero balance into a huge one", async () => {
      // Pre-0.8 this was the catastrophic bug: `0 - 1` wrapping to 2**256-1,
      // handing an attacker the entire address space of tokens. Here the
      // require catches it first, and the checked subtraction backstops it.
      const { token, alice, bob } = await loadFixture(deployTokenFixture);

      await expect(token.connect(alice).transfer(bob.address, 1n)).to.be.reverted;

      expect(await token.balanceOf(alice.address)).to.equal(0n);
      expect(await token.balanceOf(alice.address)).to.be.lessThan(TOTAL_SUPPLY);
    });

    it("rejects a near-uint256-max amount without arithmetic damage", async () => {
      const { token, alice } = await loadFixture(deployTokenFixture);
      const maxUint256 = 2n ** 256n - 1n;

      await expect(token.transfer(alice.address, maxUint256)).to.be.revertedWith(
        "Insufficient funds",
      );
      expect(await token.totalSupply()).to.equal(TOTAL_SUPPLY);
    });

    it("keeps the sum of balances equal to totalSupply after failed attacks", async () => {
      const { token, deployer, alice, bob } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 10n * ONE_TOKEN);

      const attempts = [
        11n * ONE_TOKEN, // just over the balance
        10n * ONE_TOKEN + 1n, // over by one base unit
        TOTAL_SUPPLY, // the whole supply
        2n ** 255n, // absurd
        2n ** 256n - 1n, // uint256 max
      ];

      for (const amount of attempts) {
        await expect(token.connect(alice).transfer(bob.address, amount)).to.be.reverted;
      }

      const sum =
        (await token.balanceOf(deployer.address)) +
        (await token.balanceOf(alice.address)) +
        (await token.balanceOf(bob.address));

      expect(sum).to.equal(TOTAL_SUPPLY);
      expect(await token.balanceOf(alice.address)).to.equal(10n * ONE_TOKEN);
    });

    it("cannot overflow the recipient balance", async () => {
      // Crediting cannot overflow because the sum of all balances is bounded by
      // totalSupply, which is fixed far below uint256 max. Demonstrated by
      // funnelling the entire supply into one account.
      const { token, alice } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, TOTAL_SUPPLY);

      expect(await token.balanceOf(alice.address)).to.equal(TOTAL_SUPPLY);
      expect(await token.balanceOf(alice.address)).to.be.lessThan(2n ** 256n - 1n);
    });
  });

  // =====================================================================
  describe("Security — zero address", () => {
    it("rejects a transfer to the zero address", async () => {
      // Not a burn — a silent divergence between totalSupply and the sum of
      // balances, with the tokens stranded where nobody holds the key.
      const { token } = await loadFixture(deployTokenFixture);

      await expect(token.transfer(ethers.ZeroAddress, ONE_TOKEN)).to.be.revertedWith(
        "Transfer to the zero address",
      );
    });

    it("rejects even a zero-value transfer to the zero address", async () => {
      // The recipient check runs before any amount reasoning, so the two rules
      // compose in the strict direction.
      const { token } = await loadFixture(deployTokenFixture);

      await expect(token.transfer(ethers.ZeroAddress, 0n)).to.be.revertedWith(
        "Transfer to the zero address",
      );
    });

    it("checks the recipient before the balance", async () => {
      // An account with no balance sending to address(0) must surface the
      // recipient error, proving the ordering rather than assuming it.
      const { token, alice } = await loadFixture(deployTokenFixture);

      await expect(
        token.connect(alice).transfer(ethers.ZeroAddress, 5n * ONE_TOKEN),
      ).to.be.revertedWith("Transfer to the zero address");
    });

    it("leaves the supply intact after a rejected zero-address transfer", async () => {
      const { token } = await loadFixture(deployTokenFixture);

      await expect(token.transfer(ethers.ZeroAddress, ONE_TOKEN)).to.be.reverted;

      expect(await token.totalSupply()).to.equal(TOTAL_SUPPLY);
      expect(await token.balanceOf(ethers.ZeroAddress)).to.equal(0n);
    });
  });

  // =====================================================================
  describe("Edge cases", () => {
    it("permits draining the balance to exactly zero", async () => {
      // The guard is `>=`, not `>`. With `>` every holder's final token would
      // be stranded forever — a bug that only appears at the boundary.
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const balance = await token.balanceOf(deployer.address);

      await expect(token.transfer(alice.address, balance)).to.not.be.reverted;

      expect(await token.balanceOf(deployer.address)).to.equal(0n);
      expect(await token.balanceOf(alice.address)).to.equal(balance);
    });

    it("treats a zero-value transfer as valid and still emits the event", async () => {
      // Mandated by ERC-20. Rejecting zero-transfers looks like tidy input
      // validation and is actually a compatibility bug: batch payout loops
      // revert mid-flight on any zero-share recipient.
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);

      await expect(token.transfer(alice.address, 0n))
        .to.emit(token, "Transfer")
        .withArgs(deployer.address, alice.address, 0n);
    });

    it("changes no balance on a zero-value transfer", async () => {
      const { token, deployer, alice } = await loadFixture(deployTokenFixture);
      const senderBefore = await token.balanceOf(deployer.address);

      await token.transfer(alice.address, 0n);

      expect(await token.balanceOf(deployer.address)).to.equal(senderBefore);
      expect(await token.balanceOf(alice.address)).to.equal(0n);
    });

    it("allows a zero-value transfer from an account with no balance", async () => {
      // `0 >= 0` holds, so the authorisation check passes for an empty account.
      const { token, alice, bob } = await loadFixture(deployTokenFixture);
      await expect(token.connect(alice).transfer(bob.address, 0n)).to.not.be.reverted;
    });

    it("transfers a single base unit (one wei of token)", async () => {
      const { token, alice } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 1n);

      expect(await token.balanceOf(alice.address)).to.equal(1n);
    });

    it("leaves the balance unchanged on a self-transfer", async () => {
      // Debit and credit hit the same storage slot; the debit's write-back
      // completes before the credit reads it, so the two net to zero.
      const { token, deployer } = await loadFixture(deployTokenFixture);
      const before = await token.balanceOf(deployer.address);

      await expect(token.transfer(deployer.address, 500n * ONE_TOKEN))
        .to.emit(token, "Transfer")
        .withArgs(deployer.address, deployer.address, 500n * ONE_TOKEN);

      expect(await token.balanceOf(deployer.address)).to.equal(before);
    });

    it("lets a full-balance self-transfer succeed without stranding funds", async () => {
      const { token, deployer } = await loadFixture(deployTokenFixture);
      const before = await token.balanceOf(deployer.address);

      await token.transfer(deployer.address, before);

      expect(await token.balanceOf(deployer.address)).to.equal(before);
    });

    it("emits one event per transfer, with exact values", async () => {
      const { token, deployer, alice, bob } = await loadFixture(deployTokenFixture);
      const amounts = [1n, ONE_TOKEN, 999n * ONE_TOKEN, 0n];

      for (const amount of amounts) {
        const recipient = amount % 2n === 0n ? alice : bob;
        const tx = await token.transfer(recipient.address, amount);
        const receipt = await tx.wait();

        const logs = (receipt?.logs ?? []).filter(
          (log) => log.topics[0] === token.interface.getEvent("Transfer").topicHash,
        );

        expect(logs).to.have.lengthOf(1);

        const parsed = token.interface.parseLog({
          topics: [...logs[0].topics],
          data: logs[0].data,
        });

        expect(parsed?.args.from).to.equal(deployer.address);
        expect(parsed?.args.to).to.equal(recipient.address);
        expect(parsed?.args.value).to.equal(amount);
      }
    });
  });

  // =====================================================================
  describe("Precision — 256-bit exactness", () => {
    it("moves an amount that a JS Number cannot represent, exactly", async () => {
      // Number.MAX_SAFE_INTEGER is 2**53-1 ≈ 9.007e15. A single token at 18
      // decimals is 1e18 — already ~111x past the point where doubles begin
      // silently rounding. This is the precision threat in one assertion.
      const { token, alice } = await loadFixture(deployTokenFixture);
      const amount = 1_234_567_890_123_456_789n;

      expect(amount).to.be.greaterThan(BigInt(Number.MAX_SAFE_INTEGER));

      await token.transfer(alice.address, amount);

      // Not "approximately" — exactly. All 19 digits survive.
      expect(await token.balanceOf(alice.address)).to.equal(amount);
    });

    it("demonstrates the loss that a Number round-trip would have caused", async () => {
      const { token, alice } = await loadFixture(deployTokenFixture);
      const amount = 1_234_567_890_123_456_789n;

      await token.transfer(alice.address, amount);
      const onChain = await token.balanceOf(alice.address);

      // What the frontend must never do: coerce a raw balance to a double.
      const viaNumber = BigInt(Number(onChain));

      // The corruption is real, reproducible, and exact. These are the figures
      // quoted in the README, pinned here so the docs cannot drift from the
      // behaviour they describe.
      expect(onChain).to.equal(1_234_567_890_123_456_789n);
      expect(viaNumber).to.equal(1_234_567_890_123_456_768n);
      expect(viaNumber - onChain).to.equal(-21n);

      // The printed form misleads too: the shortest round-tripping string is
      // neither the original value nor the double actually stored.
      expect(String(Number(onChain))).to.equal("1234567890123456800");
    });

    it("keeps sub-unit dust exact rather than rounding it away", async () => {
      // 1 base unit = 1e-18 IOTA. A client that divided by 10**18 in integer
      // arithmetic would report this as 0 and lose the value entirely.
      const { token, alice } = await loadFixture(deployTokenFixture);

      await token.transfer(alice.address, 1n);

      const balance = await token.balanceOf(alice.address);
      expect(balance).to.equal(1n);
      expect(ethers.formatUnits(balance, 18)).to.equal("0.000000000000000001");
    });

    it("round-trips through parseUnits/formatUnits without drift", async () => {
      const { token, alice } = await loadFixture(deployTokenFixture);
      const human = "9999.123456789012345678";

      const raw = ethers.parseUnits(human, 18);
      await token.transfer(alice.address, raw);

      expect(ethers.formatUnits(await token.balanceOf(alice.address), 18)).to.equal(human);
    });

    it("distinguishes two amounts that collapse to the same double", async () => {
      // The precision-critical boundary: 1e20 and 1e20 + 1 are the same IEEE-754
      // double, so a Number-based comparison cannot tell them apart. Exact
      // integers can, and the ledger must.
      const { token, alice, bob } = await loadFixture(deployTokenFixture);
      const a = 100_000_000_000_000_000_000n;
      const b = a + 1n;

      expect(Number(a)).to.equal(Number(b)); // indistinguishable as doubles
      expect(a).to.not.equal(b); // distinct as integers

      await token.transfer(alice.address, a);
      await token.transfer(bob.address, b);

      expect(await token.balanceOf(alice.address)).to.equal(a);
      expect(await token.balanceOf(bob.address)).to.equal(b);
      expect(await token.balanceOf(bob.address)).to.not.equal(
        await token.balanceOf(alice.address),
      );
    });
  });
});
