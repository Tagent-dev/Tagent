// Tagent access to Azure OpenAI (Microsoft Foundry).
//
// Deploy into a dedicated, empty resource group (for example "tagent-ai"):
//   az group create -n tagent-ai -l eastus
//   az deployment group create -g tagent-ai -f foundry-access.bicep -p tagentPrincipalId=<object-id>
//
// Creates:
//   - one Azure OpenAI resource with API keys DISABLED (Entra ID tokens only)
//   - one chat model deployment
//   - "Cognitive Services OpenAI User" for Tagent's identity on that resource only
//   - optionally "Contributor" on this resource group only, so Tagent's Delete
//     button can remove the whole group end to end
// No secrets are created or output. Delete the resource group to remove everything.

@description('Object ID of Tagent\'s Microsoft Entra identity (AKS workload identity / managed identity).')
param tagentPrincipalId string

@description('ServicePrincipal for workload identity. User only for local testing with az login.')
@allowed(['ServicePrincipal', 'User'])
param tagentPrincipalType string = 'ServicePrincipal'

@description('Let Tagent delete this resource group from the UI (Contributor on this group only).')
param allowTagentDelete bool = true

param location string = resourceGroup().location
// Azure retires model versions; deprecating ones can't be deployed. Check with:
//   az cognitiveservices model list -l <region> --query "[?model.name=='gpt-5.4-mini']"
param modelName string = 'gpt-5.4-mini'
param modelVersion string = '2026-03-17'
param deploymentName string = 'gpt-5.4-mini'

@description('Thousands of tokens per minute for the deployment.')
@minValue(1)
param capacity int = 10

var accountName = 'tagent-aoai-${uniqueString(resourceGroup().id)}'
// Built-in role IDs (same in every tenant).
var openAIUserRoleId = '5e0bd9bd-7b93-4f28-af87-19fc36ad61bd'
var contributorRoleId = 'b24988ac-6180-42a0-ab88-20f7382dd24c'

resource account 'Microsoft.CognitiveServices/accounts@2024-10-01' = {
  name: accountName
  location: location
  kind: 'OpenAI'
  sku: { name: 'S0' }
  tags: { 'managed-by': 'tagent' }
  properties: {
    customSubDomainName: accountName
    disableLocalAuth: true
    publicNetworkAccess: 'Enabled'
  }
}

resource deployment 'Microsoft.CognitiveServices/accounts/deployments@2024-10-01' = {
  parent: account
  name: deploymentName
  sku: { name: 'GlobalStandard', capacity: capacity }
  properties: {
    model: { format: 'OpenAI', name: modelName, version: modelVersion }
  }
}

resource openAIUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: account
  name: guid(account.id, tagentPrincipalId, openAIUserRoleId)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', openAIUserRoleId)
    principalId: tagentPrincipalId
    principalType: tagentPrincipalType
  }
}

resource groupContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (allowTagentDelete) {
  name: guid(resourceGroup().id, tagentPrincipalId, contributorRoleId)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', contributorRoleId)
    principalId: tagentPrincipalId
    principalType: tagentPrincipalType
  }
}

output endpoint string = 'https://${accountName}.openai.azure.com/openai/v1/'
output deploymentName string = deployment.name
output accountName string = account.name
