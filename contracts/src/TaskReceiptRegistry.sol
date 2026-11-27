// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TaskReceiptRegistry
/// @notice Auditable on-chain attestation registry for ProofPay AI tasks settled via HSP on HSK Chain.
/// @dev This contract is strictly an attestation and audit registry, NOT an escrow contract.
///      The authorized backend attester must independently verify HSP settlement and delivery checks
///      off-chain before recording a receipt on-chain.
contract TaskReceiptRegistry {
    struct Receipt {
        bytes32 taskId;
        bytes32 artifactHash;
        bytes32 evidenceHash;
        bytes32 mandateHash;
        bytes32 settlementRef;
        address payer;
        address provider;
        address asset;
        uint256 amount;
        address attester;
        uint64 recordedAt;
        bool exists;
    }

    address public owner;
    mapping(address => bool) public isAttester;
    mapping(bytes32 => Receipt) private _receipts;
    mapping(bytes32 => bytes32) private _mandateToTaskId;
    bytes32[] private _taskIds;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event AttesterUpdated(address indexed attester, bool authorized);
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

    error Unauthorized();
    error ZeroAddress();
    error ZeroTaskId();
    error ZeroArtifactHash();
    error ZeroEvidenceHash();
    error ZeroMandateHash();
    error ZeroSettlementRef();
    error ZeroAmount();
    error ReceiptAlreadyExists(bytes32 taskId);
    error MandateAlreadyRecorded(bytes32 mandateHash);
    error ReceiptNotFound(bytes32 taskId);

    modifier onlyOwner() {
        _onlyOwner();
        _;
    }

    modifier onlyAttester() {
        _onlyAttester();
        _;
    }

    function _onlyOwner() internal view {
        if (msg.sender != owner) revert Unauthorized();
    }

    function _onlyAttester() internal view {
        if (msg.sender != owner && !isAttester[msg.sender]) revert Unauthorized();
    }

    /// @param initialAttester Optional initial attester address in addition to the deployer owner.
    ///        Pass address(0) if only the owner should initially attest receipts.
    constructor(address initialAttester) {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);

        if (initialAttester != address(0)) {
            isAttester[initialAttester] = true;
            emit AttesterUpdated(initialAttester, true);
        }
    }

    /// @notice Grants or revokes receipt attestation permission for an address.
    function setAttester(address attester, bool authorized) external onlyOwner {
        if (attester == address(0)) revert ZeroAddress();
        isAttester[attester] = authorized;
        emit AttesterUpdated(attester, authorized);
    }

    /// @notice Transfers contract ownership to a new address.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    /// @notice Records an immutable receipt attestation linking a verified task deliverable to HSP settlement.
    /// @param taskId Unique keccak256 identifier of the task.
    /// @param artifactHash Hash of the delivered provider artifact.
    /// @param evidenceHash Hash of the verification checks and acceptance decision evidence.
    /// @param mandateHash EIP-712 hash of the signed HSP payment mandate.
    /// @param settlementRef Settlement reference or transaction hash verified from HSP / HSK Chain.
    /// @param payer Authorized wallet address that signed the payment mandate.
    /// @param provider Provider wallet address that delivered the verified work.
    /// @param asset Token contract address (or sentinel address for native asset) settled for the task.
    /// @param amount Settled amount in base units of the payment asset.
    function attestReceipt(
        bytes32 taskId,
        bytes32 artifactHash,
        bytes32 evidenceHash,
        bytes32 mandateHash,
        bytes32 settlementRef,
        address payer,
        address provider,
        address asset,
        uint256 amount
    ) external onlyAttester {
        if (taskId == bytes32(0)) revert ZeroTaskId();
        if (artifactHash == bytes32(0)) revert ZeroArtifactHash();
        if (evidenceHash == bytes32(0)) revert ZeroEvidenceHash();
        if (mandateHash == bytes32(0)) revert ZeroMandateHash();
        if (settlementRef == bytes32(0)) revert ZeroSettlementRef();
        if (payer == address(0) || provider == address(0) || asset == address(0)) {
            revert ZeroAddress();
        }
        if (amount == 0) revert ZeroAmount();
        if (_receipts[taskId].exists) revert ReceiptAlreadyExists(taskId);
        if (_mandateToTaskId[mandateHash] != bytes32(0)) {
            revert MandateAlreadyRecorded(mandateHash);
        }

        uint64 timestamp = uint64(block.timestamp);
        _receipts[taskId] = Receipt({
            taskId: taskId,
            artifactHash: artifactHash,
            evidenceHash: evidenceHash,
            mandateHash: mandateHash,
            settlementRef: settlementRef,
            payer: payer,
            provider: provider,
            asset: asset,
            amount: amount,
            attester: msg.sender,
            recordedAt: timestamp,
            exists: true
        });

        _mandateToTaskId[mandateHash] = taskId;
        _taskIds.push(taskId);

        emit TaskReceiptAttested(
            taskId,
            mandateHash,
            settlementRef,
            artifactHash,
            evidenceHash,
            payer,
            provider,
            asset,
            amount,
            msg.sender,
            timestamp
        );
    }

    /// @notice Returns the recorded receipt for a taskId, reverting if not found.
    function getReceipt(bytes32 taskId) external view returns (Receipt memory) {
        Receipt memory receipt = _receipts[taskId];
        if (!receipt.exists) revert ReceiptNotFound(taskId);
        return receipt;
    }

    /// @notice Returns whether a receipt has already been attested for a taskId.
    function hasReceipt(bytes32 taskId) external view returns (bool) {
        return _receipts[taskId].exists;
    }

    /// @notice Returns the taskId associated with a recorded mandate hash, or bytes32(0) if unrecorded.
    function getTaskIdByMandate(bytes32 mandateHash) external view returns (bytes32) {
        return _mandateToTaskId[mandateHash];
    }

    /// @notice Returns the total number of attested task receipts.
    function totalReceipts() external view returns (uint256) {
        return _taskIds.length;
    }

    /// @notice Returns the taskId recorded at a given index.
    function getTaskIdAt(uint256 index) external view returns (bytes32) {
        return _taskIds[index];
    }
}
