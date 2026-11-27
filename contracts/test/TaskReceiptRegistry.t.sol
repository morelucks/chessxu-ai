// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TaskReceiptRegistry} from "../src/TaskReceiptRegistry.sol";
import {FoundryTestBase} from "./utils/Vm.sol";

contract TaskReceiptRegistryTest is FoundryTestBase {
    TaskReceiptRegistry internal registry;

    address internal constant ATTESTER = address(0xA11CE);
    address internal constant PAYER = address(0xB0B);
    address internal constant PROVIDER = address(0xCAFE);
    address internal constant ASSET = address(0xD00D);
    address internal constant STRANGER = address(0xBAD);

    bytes32 internal constant TASK_ID = keccak256("task-001");
    bytes32 internal constant ARTIFACT_HASH = keccak256("artifact-json-v1");
    bytes32 internal constant EVIDENCE_HASH = keccak256("verification-evidence-v1");
    bytes32 internal constant MANDATE_HASH = keccak256("eip712-mandate-001");
    bytes32 internal constant SETTLEMENT_REF = keccak256("hsp-settlement-tx-001");
    uint256 internal constant AMOUNT = 600_000; // 0.60 USDC (6 decimals)

    event TaskReceiptAttested(
        bytes32 indexed taskId,
        bytes32 indexed mandateHash,
        bytes32 indexed settlementRef,
        bytes32 artifactHash,
        bytes32 evidenceHash,
        address payer,
        address provider,
        address asset,
        uint256 amount,
        address attester,
        uint64 recordedAt
    );

    function setUp() public {
        registry = new TaskReceiptRegistry(ATTESTER);
    }

    function test_ConstructorSetsOwnerAndInitialAttester() public view {
        assertEq(registry.owner(), address(this));
        assertTrue(registry.isAttester(ATTESTER));
        assertFalse(registry.isAttester(STRANGER));
        assertEq(registry.totalReceipts(), 0);
    }

    function test_ConstructorAllowsZeroInitialAttester() public {
        TaskReceiptRegistry ownerOnlyRegistry = new TaskReceiptRegistry(address(0));
        assertEq(ownerOnlyRegistry.owner(), address(this));
        assertFalse(ownerOnlyRegistry.isAttester(ATTESTER));
    }

    function test_AuthorizedAttesterCanAttestReceiptAndEmitEvent() public {
        vm.warp(1_764_200_000);

        vm.expectEmit(true, true, true, true);
        emit TaskReceiptAttested(
            TASK_ID,
            MANDATE_HASH,
            SETTLEMENT_REF,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT,
            ATTESTER,
            uint64(1_764_200_000)
        );

        vm.prank(ATTESTER);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );

        assertTrue(registry.hasReceipt(TASK_ID));
        assertEq(registry.totalReceipts(), 1);
        assertEq(registry.getTaskIdAt(0), TASK_ID);
        assertEq(registry.getTaskIdByMandate(MANDATE_HASH), TASK_ID);

        TaskReceiptRegistry.Receipt memory receipt = registry.getReceipt(TASK_ID);
        assertEq(receipt.taskId, TASK_ID);
        assertEq(receipt.artifactHash, ARTIFACT_HASH);
        assertEq(receipt.evidenceHash, EVIDENCE_HASH);
        assertEq(receipt.mandateHash, MANDATE_HASH);
        assertEq(receipt.settlementRef, SETTLEMENT_REF);
        assertEq(receipt.payer, PAYER);
        assertEq(receipt.provider, PROVIDER);
        assertEq(receipt.asset, ASSET);
        assertEq(receipt.amount, AMOUNT);
        assertEq(receipt.attester, ATTESTER);
        assertEq(uint256(receipt.recordedAt), 1_764_200_000);
        assertTrue(receipt.exists);
    }

    function test_OwnerCanAttestReceiptDirectly() public {
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );

        TaskReceiptRegistry.Receipt memory receipt = registry.getReceipt(TASK_ID);
        assertEq(receipt.attester, address(this));
    }

    function test_RevertsWhenUnauthorizedCallerAttests() public {
        vm.prank(STRANGER);
        vm.expectRevert(TaskReceiptRegistry.Unauthorized.selector);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );
    }

    function test_RevertsOnDuplicateTaskId() public {
        vm.prank(ATTESTER);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );

        vm.prank(ATTESTER);
        vm.expectRevert(abi.encodeWithSelector(TaskReceiptRegistry.ReceiptAlreadyExists.selector, TASK_ID));
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            keccak256("different-mandate"),
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );
    }

    function test_RevertsOnDuplicateMandateHash() public {
        vm.prank(ATTESTER);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );

        vm.prank(ATTESTER);
        vm.expectRevert(abi.encodeWithSelector(TaskReceiptRegistry.MandateAlreadyRecorded.selector, MANDATE_HASH));
        registry.attestReceipt(
            keccak256("task-002"),
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );
    }

    function test_RevertsOnInvalidZeroInputs() public {
        vm.startPrank(ATTESTER);

        vm.expectRevert(TaskReceiptRegistry.ZeroTaskId.selector);
        registry.attestReceipt(
            bytes32(0), ARTIFACT_HASH, EVIDENCE_HASH, MANDATE_HASH, SETTLEMENT_REF, PAYER, PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroArtifactHash.selector);
        registry.attestReceipt(
            TASK_ID, bytes32(0), EVIDENCE_HASH, MANDATE_HASH, SETTLEMENT_REF, PAYER, PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroEvidenceHash.selector);
        registry.attestReceipt(
            TASK_ID, ARTIFACT_HASH, bytes32(0), MANDATE_HASH, SETTLEMENT_REF, PAYER, PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroMandateHash.selector);
        registry.attestReceipt(
            TASK_ID, ARTIFACT_HASH, EVIDENCE_HASH, bytes32(0), SETTLEMENT_REF, PAYER, PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroSettlementRef.selector);
        registry.attestReceipt(
            TASK_ID, ARTIFACT_HASH, EVIDENCE_HASH, MANDATE_HASH, bytes32(0), PAYER, PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroAddress.selector);
        registry.attestReceipt(
            TASK_ID, ARTIFACT_HASH, EVIDENCE_HASH, MANDATE_HASH, SETTLEMENT_REF, address(0), PROVIDER, ASSET, AMOUNT
        );

        vm.expectRevert(TaskReceiptRegistry.ZeroAmount.selector);
        registry.attestReceipt(
            TASK_ID, ARTIFACT_HASH, EVIDENCE_HASH, MANDATE_HASH, SETTLEMENT_REF, PAYER, PROVIDER, ASSET, 0
        );

        vm.stopPrank();
    }

    function test_GetReceiptRevertsWhenMissing() public {
        vm.expectRevert(abi.encodeWithSelector(TaskReceiptRegistry.ReceiptNotFound.selector, TASK_ID));
        registry.getReceipt(TASK_ID);
    }

    function test_OwnerCanRevokeAndGrantAttester() public {
        registry.setAttester(ATTESTER, false);
        assertFalse(registry.isAttester(ATTESTER));

        vm.prank(ATTESTER);
        vm.expectRevert(TaskReceiptRegistry.Unauthorized.selector);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );

        registry.setAttester(STRANGER, true);
        assertTrue(registry.isAttester(STRANGER));

        vm.prank(STRANGER);
        registry.attestReceipt(
            TASK_ID,
            ARTIFACT_HASH,
            EVIDENCE_HASH,
            MANDATE_HASH,
            SETTLEMENT_REF,
            PAYER,
            PROVIDER,
            ASSET,
            AMOUNT
        );
        assertTrue(registry.hasReceipt(TASK_ID));
    }

    function test_OwnershipTransferUpdatesPermissions() public {
        address newOwner = address(0x1234);
        registry.transferOwnership(newOwner);
        assertEq(registry.owner(), newOwner);

        vm.expectRevert(TaskReceiptRegistry.Unauthorized.selector);
        registry.setAttester(STRANGER, true);

        vm.prank(newOwner);
        registry.setAttester(STRANGER, true);
        assertTrue(registry.isAttester(STRANGER));
    }

    function testFuzz_AttestReceipt(
        bytes32 taskId,
        bytes32 artifactHash,
        bytes32 evidenceHash,
        bytes32 mandateHash,
        bytes32 settlementRef,
        address payer,
        address provider,
        address asset,
        uint256 amount
    ) public {
        if (
            taskId == bytes32(0) || artifactHash == bytes32(0) || evidenceHash == bytes32(0)
                || mandateHash == bytes32(0) || settlementRef == bytes32(0) || payer == address(0)
                || provider == address(0) || asset == address(0) || amount == 0
        ) {
            return;
        }

        vm.prank(ATTESTER);
        registry.attestReceipt(
            taskId, artifactHash, evidenceHash, mandateHash, settlementRef, payer, provider, asset, amount
        );

        TaskReceiptRegistry.Receipt memory receipt = registry.getReceipt(taskId);
        assertEq(receipt.mandateHash, mandateHash);
        assertEq(receipt.amount, amount);
    }
}
